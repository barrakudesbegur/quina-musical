// The mock's Redsys card frame (inSite; comandes ADR 0021): three fields and the words the real one exchanges with the
// page, as Redsys's public test terminal did on 23 Dec 2026 (comandes docs/spec/api.md › The card form). The card's last
// digit picks what paying with it answers, as Bizum's number does; a short number is a wrong one. Pure: event.ts keeps the
// forms, server.ts serves the page.

/** What a payment with a card typed in the frame answers, by its number's last digit. */
export type TypedCardOutcome = 'paid' | 'refused' | 'pending' | 'confirm' | 'lost' | 'letGo';

export function typedCardOutcome(operationId: string): TypedCardOutcome {
  const digit = /^mockcard(\d)/u.exec(operationId)?.[1] ?? '';
  const outcomes: Readonly<Record<string, TypedCardOutcome>> = { '1': 'refused', '2': 'pending', '4': 'confirm', '5': 'lost', '6': 'letGo' };
  return outcomes[digit] ?? 'paid';
}

/** Redsys's compact layout, near enough: its 20 px header, the number, then the expiry and the CVV, in the CSS it's sent. */
export function cardFrameHtml(): string {
  return `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>Redsys (fals)</title>
<style>
  header { height: 20px; }
  #box > div { display: flex; align-items: center; border-block-start: 1px solid #ddd; }
  #box > div:first-child { border: 0; }
  input { box-sizing: border-box; width: 100%; min-width: 0; padding: 0 16px; border: 0; outline: 0; background: transparent; }
</style>
</head>
<body>
<header></header>
<div id="box">
  <div><input id="card-number" inputmode="numeric" autocomplete="cc-number" placeholder="1234 5678 9012 3456" aria-label="Número de la targeta"></div>
  <div><input id="card-expiration" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" aria-label="Caducitat"><input id="card-cvv" inputmode="numeric" autocomplete="cc-csc" placeholder="CVV" aria-label="CVV"></div>
</div>
<script>
  const query = new URLSearchParams(location.search);
  const css = (name) => (query.get(name) ?? '').replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16)));
  document.body.style.cssText = css('styleBody');
  document.getElementById('box').style.cssText = css('styleBox');
  for (const input of document.querySelectorAll('input')) input.style.cssText = css('styleBoxText');
  const value = (id) => document.getElementById(id).value.replace(/\\D/g, '');
  let site;
  let used = false;
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const say = (word) => parent.postMessage(word, event.origin);
    if (event.data === 'domain') site = event.origin;
    else if (event.data?.payFromModule === true) say(site === undefined ? { error: 'msg18' } : 'merchantValidation');
    else if (event.data?.validation === 'OK') {
      const number = value('card-number');
      if (number === '') say({ error: 'msg1' });
      else if (number.length < 13) say({ error: 'msg16' });
      else if (value('card-expiration').length !== 4) say({ error: 'msg5' });
      else if (value('card-cvv').length < 3) say({ error: 'msg12' });
      else {
        say({ idOper: used ? '-1' : 'mockcard' + number.at(-1) + crypto.randomUUID().replaceAll('-', '') });
        used = true;
      }
    }
  });
</script>
</body>
</html>
`;
}
