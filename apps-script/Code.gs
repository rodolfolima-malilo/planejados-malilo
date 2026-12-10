/**
 * Leads da landing page planejados.malilomarketing.com.br
 * Cada envio do formulário: grava uma linha na aba "Leads" desta planilha
 * e manda um e-mail para EMAIL_DESTINO.
 *
 * Publicado como App da Web (Implantar > Gerenciar implantações):
 *   Executar como: Eu  |  Quem pode acessar: Qualquer pessoa
 * Depois de alterar este código, crie uma NOVA VERSÃO da implantação
 * (Gerenciar implantações > editar > Nova versão). A URL continua a mesma.
 */

const EMAIL_DESTINO = 'rodolfo.lima@malilomarketing.com.br';
const NOME_ABA = 'Leads';
const CABECALHO = [
  'Data/hora', 'Nome', 'WhatsApp', 'Abrir WhatsApp', 'Loja', 'Tipo de negócio',
  'Investimento em marketing', 'utm_source', 'utm_medium', 'utm_campaign',
  'utm_content', 'utm_term', 'gclid', 'fbclid', 'Página', 'Status'
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (d.empresa_site) return resposta_({ ok: true }); // robô (campo anti-spam preenchido)
    if (!d.nome || !d.whatsapp || !d.loja) return resposta_({ ok: false, erro: 'campos_obrigatorios' });

    const o = d.origem || {};
    const zap = String(d.whatsapp).replace(/\D/g, '');
    const linkZap = 'https://wa.me/55' + zap;

    aba_().appendRow([
      new Date(),
      limpa_(d.nome),
      "'" + zap,
      linkZap,
      limpa_(d.loja),
      limpa_(d.tipo_negocio),
      limpa_(d.investimento_marketing),
      limpa_(o.utm_source), limpa_(o.utm_medium), limpa_(o.utm_campaign),
      limpa_(o.utm_content), limpa_(o.utm_term), limpa_(o.gclid), limpa_(o.fbclid),
      limpa_(d.pagina),
      'Novo'
    ]);

    const linhas = [
      ['Nome', d.nome], ['WhatsApp', zap], ['Loja', d.loja],
      ['Tipo de negócio', d.tipo_negocio], ['Investimento em marketing', d.investimento_marketing],
      ['Origem', [o.utm_source, o.utm_medium, o.utm_campaign].filter(String).join(' / ') || 'direto / não informado'],
      ['Página', d.pagina]
    ].map(function (l) {
      return '<tr><td style="padding:6px 12px;color:#666">' + html_(l[0]) + '</td><td style="padding:6px 12px"><b>' + html_(l[1] || '-') + '</b></td></tr>';
    }).join('');

    MailApp.sendEmail({
      to: EMAIL_DESTINO,
      subject: 'Novo lead · Diagnóstico · ' + String(d.loja).slice(0, 80),
      name: 'LP Planejados',
      htmlBody:
        '<p style="font-family:Arial,sans-serif">Novo pedido de diagnóstico pela landing page.</p>' +
        '<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">' + linhas + '</table>' +
        '<p style="font-family:Arial,sans-serif"><a href="' + linkZap + '">Chamar no WhatsApp</a> · ' +
        '<a href="' + SpreadsheetApp.getActiveSpreadsheet().getUrl() + '">Abrir planilha de leads</a></p>'
    });

    return resposta_({ ok: true });
  } catch (err) {
    console.error(err);
    return resposta_({ ok: false, erro: String(err) });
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

function limpa_(v) {
  v = (v === undefined || v === null) ? '' : String(v).slice(0, 300);
  return /^[=+\-@]/.test(v) ? "'" + v : v; // evita fórmula injetada na planilha
}

function html_(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resposta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
