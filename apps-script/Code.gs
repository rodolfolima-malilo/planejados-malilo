/**
 * @OnlyCurrentDoc
 * (o script só tem permissão para ESTA planilha, não para todas as planilhas da conta)
 *
 * Leads da landing page planejados.malilomarketing.com.br
 * Cada envio do formulário: grava uma linha na aba "Leads" desta planilha
 * e manda um e-mail para EMAIL_DESTINO.
 *
 * Publicado como App da Web (Implantar > Gerenciar implantações):
 *   Executar como: Eu  |  Quem pode acessar: Qualquer pessoa
 * Depois de alterar este código, crie uma NOVA VERSÃO da implantação
 * (Gerenciar implantações > editar > Nova versão). A URL continua a mesma.
 *
 * Proteções (v2):
 *  - aceita só envios pequenos (até 4 KB) e em formato JSON
 *  - valida nome, loja, WhatsApp (DDD + 8/9 dígitos) e as opções dos campos de seleção
 *  - campo-armadilha contra robôs (empresa_site)
 *  - mesmo WhatsApp: ignora reenvio por 10 minutos (sem linha nem e-mail duplicados)
 *  - limite geral de LIMITE_POR_HORA leads por hora; acima disso recusa e avisa por e-mail (1 aviso por hora)
 *  - não manda e-mail se a cota diária do Google estiver quase no fim (o lead continua sendo gravado)
 *  - não devolve detalhes de erro interno para quem chamou
 */

const EMAIL_DESTINO = 'rodolfo.lima@malilomarketing.com.br';
const NOME_ABA = 'Leads';
const LIMITE_POR_HORA = 30;
const BLOQUEIO_REENVIO_SEG = 600; // 10 minutos
const TAMANHO_MAX_ENVIO = 4000;   // caracteres

const TIPOS_NEGOCIO = ['Loja de móveis planejados', 'Studio', 'Marcenaria', 'Franquia', 'Outro'];
const FAIXAS_INVESTIMENTO = [
  'Ainda não invisto', 'Até R$ 3 mil por mês', 'De R$ 3 mil a R$ 5 mil por mês',
  'De R$ 5 mil a R$ 10 mil por mês', 'Acima de R$ 10 mil por mês'
];

const CABECALHO = [
  'Data/hora', 'Nome', 'WhatsApp', 'Abrir WhatsApp', 'Loja', 'Tipo de negócio',
  'Investimento em marketing', 'utm_source', 'utm_medium', 'utm_campaign',
  'utm_content', 'utm_term', 'gclid', 'fbclid', 'Página', 'Status'
];

function doPost(e) {
  // 1) Tamanho e formato, antes de qualquer outra coisa
  const bruto = (e && e.postData && e.postData.contents) || '';
  if (!bruto || bruto.length > TAMANHO_MAX_ENVIO) return resposta_({ ok: false, erro: 'envio_invalido' });

  let d;
  try { d = JSON.parse(bruto); } catch (x) { return resposta_({ ok: false, erro: 'envio_invalido' }); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return resposta_({ ok: false, erro: 'envio_invalido' });

  // 2) Robô que preencheu o campo-armadilha: finge sucesso e não grava nada
  if (d.empresa_site) return resposta_({ ok: true });

  // 3) Validação dos campos
  const nome = texto_(d.nome, 120);
  const loja = texto_(d.loja, 120);
  const zap = telefone_(d.whatsapp);
  const tipo = String(d.tipo_negocio || '');
  const investimento = String(d.investimento_marketing || '');

  if (nome.length < 2 || loja.length < 2) return resposta_({ ok: false, erro: 'campos_obrigatorios' });
  if (!zap) return resposta_({ ok: false, erro: 'whatsapp_invalido' });
  if (TIPOS_NEGOCIO.indexOf(tipo) < 0 || FAIXAS_INVESTIMENTO.indexOf(investimento) < 0) {
    return resposta_({ ok: false, erro: 'opcao_invalida' });
  }

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    // 4) Mesmo WhatsApp em menos de 10 min: responde ok (a pessoa segue para o WhatsApp) sem duplicar
    const chaveZap = 'zap_' + zap;
    if (cache.get(chaveZap)) return resposta_({ ok: true });

    // 5) Limite geral por hora
    const hora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMddHH');
    const chaveHora = 'hora_' + hora;
    const qtd = Number(cache.get(chaveHora) || 0);
    if (qtd >= LIMITE_POR_HORA) {
      avisaLimite_(hora);
      return resposta_({ ok: false, erro: 'limite' });
    }

    const o = (d.origem && typeof d.origem === 'object') ? d.origem : {};
    const linkZap = 'https://wa.me/55' + zap;

    aba_().appendRow([
      new Date(),
      limpa_(nome),
      "'" + zap,
      linkZap,
      limpa_(loja),
      tipo,
      investimento,
      limpa_(o.utm_source), limpa_(o.utm_medium), limpa_(o.utm_campaign),
      limpa_(o.utm_content), limpa_(o.utm_term), limpa_(o.gclid), limpa_(o.fbclid),
      limpa_(paginaPermitida_(d.pagina)),
      'Novo'
    ]);

    cache.put(chaveZap, '1', BLOQUEIO_REENVIO_SEG);
    cache.put(chaveHora, String(qtd + 1), 3600);

    // 6) E-mail (só se ainda houver cota; o lead já está salvo na planilha)
    if (MailApp.getRemainingDailyQuota() > 5) {
      const linhas = [
        ['Nome', nome], ['WhatsApp', zap], ['Loja', loja],
        ['Tipo de negócio', tipo], ['Investimento em marketing', investimento],
        ['Origem', [o.utm_source, o.utm_medium, o.utm_campaign].map(function (v) { return texto_(v, 100); })
          .filter(String).join(' / ') || 'direto / não informado'],
        ['Página', paginaPermitida_(d.pagina)]
      ].map(function (l) {
        return '<tr><td style="padding:6px 12px;color:#666">' + html_(l[0]) + '</td><td style="padding:6px 12px"><b>' + html_(l[1] || '-') + '</b></td></tr>';
      }).join('');

      MailApp.sendEmail({
        to: EMAIL_DESTINO,
        subject: 'Novo lead · Diagnóstico · ' + loja.slice(0, 80),
        name: 'LP Planejados',
        htmlBody:
          '<p style="font-family:Arial,sans-serif">Novo pedido de diagnóstico pela landing page.</p>' +
          '<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">' + linhas + '</table>' +
          '<p style="font-family:Arial,sans-serif"><a href="' + linkZap + '">Chamar no WhatsApp</a> · ' +
          '<a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">Abrir planilha de leads</a></p>'
      });
    }

    return resposta_({ ok: true });
  } catch (err) {
    console.error(err);
    return resposta_({ ok: false, erro: 'erro_interno' });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/** Abre a aba de leads, criando com cabeçalho se ainda não existir. */
function aba_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(NOME_ABA);
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName(NOME_ABA);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(CABECALHO);
    sh.getRange(1, 1, 1, CABECALHO.length).setFontWeight('bold').setBackground('#1d1d1b').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  return sh;
}

/** Execute esta função uma vez no editor para autorizar planilha e e-mail. */
function autorizar() {
  aba_();
  Logger.log('Cota de e-mails restante hoje: ' + MailApp.getRemainingDailyQuota());
}

/** Um único aviso por hora quando o limite de leads é atingido (sinal de spam). */
function avisaLimite_(hora) {
  const cache = CacheService.getScriptCache();
  const chave = 'aviso_' + hora;
  if (cache.get(chave)) return;
  cache.put(chave, '1', 3600);
  if (MailApp.getRemainingDailyQuota() > 2) {
    MailApp.sendEmail(EMAIL_DESTINO, 'Atenção: limite de leads por hora atingido na LP Planejados',
      'O formulário recebeu mais de ' + LIMITE_POR_HORA + ' envios nesta hora e passou a recusar novos envios ' +
      'até a próxima hora. Pode ser spam. Confira a planilha de leads.');
  }
}

/** WhatsApp brasileiro: devolve DDD + número (10 ou 11 dígitos) ou '' se inválido. */
function telefone_(v) {
  let n = String(v || '').replace(/\D/g, '');
  if ((n.length === 12 || n.length === 13) && n.indexOf('55') === 0) n = n.slice(2);
  if (n.length !== 10 && n.length !== 11) return '';
  const ddd = Number(n.slice(0, 2));
  if (ddd < 11 || ddd > 99) return '';
  if (n.length === 11 && n.charAt(2) !== '9') return '';
  if (/^(\d)\1+$/.test(n.slice(2))) return ''; // 99999-9999, 00000-0000...
  return n;
}

/** Texto limpo: sem quebras de linha nem caracteres de controle, tamanho máximo. */
function texto_(v, max) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Só registra a página se for do próprio domínio da LP. */
function paginaPermitida_(v) {
  const p = texto_(v, 300);
  return /^https:\/\/planejados\.malilomarketing\.com\.br(\/|$|\?)/.test(p) ? p : '';
}

function limpa_(v) {
  v = texto_(v, 300);
  return /^[=+\-@]/.test(v) ? "'" + v : v; // evita fórmula injetada na planilha
}

function html_(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function resposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
