/* Local drawings used by the static landing page and the prototype. */
function illustration(type, color, choice = 0) {
  const c = color || "#b56b34";
  let shape = "";
  if (type === "mix")
    return (
      '<svg viewBox="0 0 360 222" aria-hidden="true"><g transform="translate(-47 2) scale(.81)">' +
      illustration("shirt", "#edcea1") +
      '</g><g transform="translate(128 9) scale(.67)">' +
      illustration("phone", "#91a9b9") +
      '</g><g transform="translate(53 77) scale(.68)">' +
      illustration("shoe", "#e3af7a") +
      "</g></svg>"
    );
  if (type === "shoe")
    shape = `<g stroke="#443727" stroke-width="2" stroke-linejoin="round">
 <path d="M46 174L50 90Q80 61 100 98L140 108L167 60L240 121Q260 135 293 141Q324 148 314 177Q215 205 46 174" fill="${c}"/>
 <path d="M48 157Q220 184 315 155L316 181Q220 205 45 181Z" fill="#fff8e9"/>
 <path d="M61 139L75 108Q145 144 200 121L232 145Q148 157 61 139" fill="#9d5436"/>
 <path d="M155 93L179 78M175 104L195 92M196 115L211 106M217 129L231 118" stroke="#fff7ea" stroke-width="8" stroke-linecap="round"/>
 </g>`;
  if (type === "groceries")
    shape = `<rect x="115" y="20" width="130" height="179" rx="13" fill="#e2bc78" stroke="#99753e" stroke-width="3"/>
 <path d="M118 38h124M118 181h124" stroke="#8b6431" stroke-width="4"/>
 <rect x="115" y="69" width="130" height="83" fill="#355346"/>
 <path d="M181 138Q132 99 182 78Q226 105 181 138" fill="#f5e3bd"/>
 <path d="M181 138Q190 110 174 92" fill="none" stroke="#355346" stroke-width="5"/>`;
  if (type === "sofa")
    shape =
      '<rect x="35" y="30" width="136" height="112" rx="66" fill="#fff" opacity=".6"/><path d="M102 30v110M36 84h133" stroke="#e5dfcf" stroke-width="4"/><path d="M316 155V58m-24 99h48" stroke="#6e6455" stroke-width="4"/><path d="M281 73l17-45h36l17 45" fill="#fff9ea"/><path d="M61 187v15m235-15v15" stroke="' +
      (choice === 1 ? "#20202c" : "#685040") +
      '" stroke-width="9"/><g fill="' +
      c +
      '" stroke="#393326" stroke-opacity=".26" stroke-width="2"><rect x="47" y="92" width="262" height="90" rx="18"/><rect x="59" y="82" width="115" height="66" rx="13"/><rect x="178" y="82" width="115" height="66" rx="13"/><rect x="41" y="149" width="274" height="40" rx="10"/><rect x="52" y="137" width="126" height="27" rx="9"/><rect x="178" y="137" width="126" height="27" rx="9"/><rect x="30" y="122" width="37" height="65" rx="13"/><rect x="287" y="122" width="37" height="65" rx="13"/></g><rect transform="rotate(-13 115 117)" x="89" y="92" width="47" height="47" rx="8" fill="#f6dbb4"/>';
  if (type === "shirt")
    shape =
      '<circle cx="182" cy="108" r="99" fill="#fff" opacity=".55"/><g fill="' +
      c +
      '" stroke="#644037" stroke-width="1.8" stroke-linejoin="round"><path d="M147 31l-44 20-41 62 43 23 14-21-6 82q68 16 134 0l-6-82 14 21 43-23-41-62-44-20-12-8h-42z"/><path d="M147 31l-9 42 28-6 14 21 14-21 28 6-9-42-33 38z"/><path d="M180 70v131m14-104h33v28l-17 5-16-5zM103 51l16 64m138-64-16 64" fill="none" stroke-width="1.2"/></g><g fill="#634338"><circle cx="174" cy="104" r="2.6"/><circle cx="174" cy="133" r="2.6"/><circle cx="174" cy="162" r="2.6"/></g>';
  if (type === "phone")
    shape =
      '<g transform="rotate(-13 144 112)"><rect x="93" y="19" width="105" height="190" rx="17" fill="' +
      c +
      '" stroke="#3a4a60" stroke-width="3"/><g fill="#182539" stroke="#ecf2fc" stroke-width="3"><circle cx="117" cy="45" r="13"/><circle cx="117" cy="76" r="13"/><circle cx="146" cy="61" r="13"/></g></g><g transform="rotate(11 218 110)"><rect x="169" y="12" width="105" height="195" rx="17" fill="#192133"/><rect x="174" y="17" width="95" height="185" rx="13" fill="#305492"/><path d="M174 89q47 46 95-54v75q-33 89-95 39" fill="' +
      c +
      '"/><path d="M174 132q37 60 95-18v23q-49 93-95 19" fill="#f5faff"/><rect x="202" y="21" width="38" height="9" rx="4" fill="#182337"/></g>';

  if (type === "bag")
    shape =
      `
 <g stroke-linecap="round" stroke-linejoin="round">
 <path d="M131 84C125 2 221 1 223 79" fill="none" stroke="#593421" stroke-width="10"/>
 <path d="M111 79L251 68L279 185L254 198L95 191Z" fill="#653821"/>
 <path d="M86 74L232 74L254 198L72 198Z" fill="` +
      c +
      `" stroke="#673e29" stroke-width="2"/>
 <path d="M85 77L231 76L247 133Q160 162 79 130Z" fill="#41230f" opacity=".22"/>
 <path d="M86 74L232 74L240 118Q173 159 81 121Z" fill="` +
      c +
      `" stroke="#754126" stroke-width="2"/>
 <path d="M92 84L86 117Q162 151 235 115L227 84Z" fill="none" stroke="#ffdda7" stroke-dasharray="3 3"/>
 <path d="M121 85C119 3 208 5 208 85" stroke="#663514" stroke-width="11" fill="none"/>
 <path d="M121 85C119 3 208 5 208 85" stroke="` +
      c +
      `" stroke-width="7" fill="none"/>
 <g stroke="#94571d" fill="#f2ce7d"><rect x="113" y="81" width="16" height="12" rx="3"/><rect x="200" y="81" width="16" height="12" rx="3"/><rect x="149" y="127" width="31" height="21" rx="4"/></g>
 <rect x="157" y="134" width="15" height="6" rx="2" fill="#865125"/>
 <path d="M90 149L84 189H241" stroke="#f3d2a6" stroke-dasharray="3 3" fill="none"/>
 <path d="M237 78L264 173L251 190" stroke="#b87748" stroke-width="3" fill="none"/>
 </g>`;
  if (type === "watch")
    shape =
      `<g transform="rotate(17 180 111)">
 <rect x="139" y="6" width="82" height="208" rx="26" fill="` +
      c +
      `" stroke="#464f53" stroke-width="2"/>
 <rect x="236" y="81" width="12" height="27" rx="5" fill="#98a3aa"/>
 <rect x="118" y="43" width="124" height="134" rx="35" fill="#161f25" stroke="#b1babe" stroke-width="6"/>
 <rect x="126" y="51" width="108" height="118" rx="28" fill="#0f141c" stroke="#5a6367"/>
 <circle cx="180" cy="110" r="41" fill="none" stroke="#354854" stroke-width="9"/>
 <circle cx="180" cy="110" r="41" fill="none" stroke="#90e5b7" stroke-width="9" stroke-dasharray="189 280" stroke-linecap="round"/>
 <circle cx="180" cy="110" r="28" fill="none" stroke="#89b8ee" stroke-width="7" stroke-dasharray="96 200" stroke-linecap="round"/>
 <path d="M159 94L180 110L210 84" fill="none" stroke="white" stroke-width="5" stroke-linecap="round"/>
 <path d="M180 110L194 137" stroke="#eb895b" stroke-width="2"/>
 <circle cx="180" cy="110" r="4" fill="white"/></g>`;
  if (type === "table")
    shape =
      `<g stroke="#63351e" stroke-width="3" fill="` +
      c +
      `">
 <path d="M64 104L52 199H69L87 111M270 99L282 195H300L289 96M180 89V181H201V89"/>
 <rect x="39" y="76" width="282" height="50" rx="22"/>
 <ellipse cx="180" cy="78" rx="141" ry="32" fill="#dcb087"/></g>
 <rect x="104" y="64" width="80" height="13" fill="#e5d5bd"/><rect x="113" y="54" width="62" height="10" fill="#627361"/>
 <path d="M218 25H240Q265 79 223 76Q198 72 218 25" fill="#869d81"/>`;
  return (
    '<svg viewBox="0 0 360 222" aria-hidden="true"><ellipse cx="180" cy="203" rx="138" ry="10" fill="#211626" opacity=".09"/>' +
    shape +
    "</svg>"
  );
}
