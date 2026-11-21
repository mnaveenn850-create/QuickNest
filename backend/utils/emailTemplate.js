function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Renders a branded, table-based HTML email (matching the app's indigo
// "Smart Apartment" design). Table layout + inline styles are used deliberately —
// most email clients (Outlook in particular) strip <style> blocks and
// ignore modern CSS, so this is the layout that renders consistently.
function renderEmail({ heading, bodyLines, ctaLabel, ctaUrl, footerNote, highlight }) {
  const para = (line) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#344054;">${escapeHtml(line)}</p>`;
  // `highlight` (e.g. a sign-in code) is shown big, right after the first line.
  const codeHtml = highlight
    ? `<div style="margin:4px 0 20px;padding:16px 20px;background-color:#E3F1EA;border:1px solid #B9DCCB;border-radius:10px;text-align:center;font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#124538;">${escapeHtml(highlight)}</div>`
    : '';
  const bodyHtml = highlight
    ? para(bodyLines[0]) + codeHtml + bodyLines.slice(1).map(para).join('')
    : bodyLines.map(para).join('');

  const ctaHtml = ctaUrl ? `
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
                <tr>
                  <td style="border-radius:8px;background-color:#1D6F55;">
                    <a href="${ctaUrl}" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(ctaLabel)}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 6px;font-size:13px;color:#98A2B3;">Or paste this link into your browser:</p>
              <p style="margin:0 0 4px;font-size:13px;word-break:break-all;"><a href="${ctaUrl}" style="color:#1D6F55;">${ctaUrl}</a></p>` : '';

  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background-color:#F5F3EE;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F5F3EE;padding:32px 16px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;border:1px solid #E7E3D9;">
            <tr>
              <td style="background-color:#1D6F55;padding:24px 40px;border-radius:12px 12px 0 0;">
                <span style="font-size:19px;font-weight:700;color:#ffffff;">Smart Apartment</span>
                <span style="font-size:13px;color:#CFE8DB;margin-left:8px;">complaint &amp; issue tracking</span>
              </td>
            </tr>
            <tr>
              <td style="padding:40px 40px 32px;">
                <h1 style="margin:0 0 20px;font-size:20px;font-weight:600;color:#101828;">${escapeHtml(heading)}</h1>
                ${bodyHtml}
                ${ctaHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 40px 28px;border-top:1px solid #E7E3D9;">
                <p style="margin:0;font-size:12px;line-height:1.6;color:#98A2B3;">${escapeHtml(footerNote || 'This is an automated message — please do not reply to this email.')}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

module.exports = { renderEmail };
