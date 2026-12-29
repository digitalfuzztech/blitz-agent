import type { PageData } from './quality-policy.ts'

const escapeText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function compileQualityPage(data: PageData) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Delivery FAQ</title><style>body{font:18px system-ui;color:#18253a;background:#eef4ff;margin:0;padding:1rem}
main{background:white;border-radius:1rem;padding:clamp(1rem,5vw,3rem);max-width:40rem;margin:auto;overflow-wrap:anywhere}
button{font:inherit;padding:.7rem;background:#15366d;color:white;border:0;border-radius:.4rem;max-width:100%}
h1{font-size:clamp(1.4rem,5vw,2rem)}</style>
<main><h1>${escapeText(data.heading)}</h1><button type="button" aria-controls="details" aria-expanded="false">${escapeText(data.action)}</button>
<p id="details" hidden>${escapeText(data.details)}</p></main></html>\n`
}
