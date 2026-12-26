import{n as e,t}from"./jsx-runtime-BjLx7v8f.js";import{a as n,g as r,s as i,t as a}from"./deskText-CJ3JPXJI.js";import{t as o}from"./react-dom-CNxqOzA3.js";var s=e();function c(e,t){let n=new Map(e.map(e=>[e.id,e])),r=[],i=n.get(t)?.parentId;for(;i&&n.has(i)&&!r.includes(i);)r.unshift(i),i=n.get(i)?.parentId;return r}function l(e,t,n){let r=e.find(e=>e.id===t),i=e.find(e=>e.id===n);if(r?.type!==`folder`||i?.type!==`folder`||t===n||c(e,n).includes(t))throw Error(`Kein gültiger Zielordner.`);let a=e.filter(e=>e.parentId===t);return[...e.filter(e=>e.id!==t&&e.parentId!==t),...a.map(e=>({...e,parentId:n}))]}function u(e,t){let n=new Set(e.map(e=>e.id));if(t.items.some(e=>n.has(e.id)))throw Error(`Diese Einträge gibt es schon.`);let r=t.items.map(e=>e.id===t.root&&e.parentId&&!n.has(e.parentId)?{...e,parentId:null}:e);return[...e,...r]}function d(e,t,n){let r=e.find(e=>e.id===t);if(!r)return e;let i=e.filter(e=>e.parentId===r.parentId&&e.type===r.type),a=i[i.indexOf(r)+n];return a?e.map(e=>e===a?r:e===r?a:e):e}function f(e,t){let n=[{where:`Titel`,text:e.path}],o=(e,t,r)=>{t?.trim()&&n.push({where:e,text:t,target:r})};o(`Verfasser`,e.author);for(let e of t?.texts??[])o(`Text`,e.text,e.id),e.functionExpression!==e.text&&o(`Funktion`,e.functionExpression,e.id);for(let e of t?.stickies??[]){if(e.box){o(`Textfeld`,i(e.box.html),e.id);for(let t of r(e.box.html))o(`Tag`,[a[t.kind]?.label,t.text,t.due].filter(Boolean).join(` `),e.id);if(/<table\b/i.test(e.box.html))for(let t of e.box.html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi))o(`Tabelle`,i(t[0]),e.id)}else e.tbl?o(`Tabelle`,e.tbl.cells.map(e=>e.join(` `)).join(`
`),e.id):o(e.cmt?`Kommentar`:`Zettel`,e.text,e.id);for(let t of e.cmt?.replies??[])o(`Kommentar`,t.text,e.id)}for(let e of t?.sources?.entries??[])o(`Quelle`,[e.title,e.author,e.year,e.publisher,e.link].filter(Boolean).join(` `));for(let e of t?.audio??[]){o(`Audio`,e.name);for(let t of e.cues??[])o(`Transkript`,t.text,e.id?`sound:`+t.second+`:`+e.id:void 0)}for(let e of t?.images??[])o(`Diagramm`,e.diagram,e.id),o(`Bild`,e.alt,e.id),o(`OCR`,e.ocr,e.id);return{note:e,parts:n}}function p(e){return Array.from(e.toLowerCase().matchAll(/"([^"]+)"|(\S+)/g),e=>e[1]||e[2])}function m(e,t,n=``,r=``,i=``){let a=p(t),o=[];if(!a.length&&!r)return o;for(let{note:t,parts:s}of e){if(!h(t,n,i))continue;let e=t.path.toLowerCase();for(let n of s){if(r&&n.where!==r)continue;let s=n.text.toLowerCase(),c=a.find(e=>s.includes(e))??``;if(a.length&&!r&&!c||!a.every(t=>s.includes(t)||e.includes(t)))continue;let l=c?s.indexOf(c):0,u=(l>30?`… `:``)+n.text.slice(Math.max(0,l-30),l+90).replace(/\s+/g,` `);o.push({note:t,where:n.where,target:n.target,snippet:u,word:c,score:(n.where===`Titel`?10:0)+(t.id===i?2:0)})}}return o.sort((e,t)=>t.score-e.score)}function h(e,t,n){return!t||(t===`@note`?e.id===n:t===`@star`?!!e.favorite:!!e.ancestors?.includes(t))}function g(e=new Date){return[e.getFullYear(),String(e.getMonth()+1).padStart(2,`0`),String(e.getDate()).padStart(2,`0`)].join(`-`)}function _(e,t,r){return`<div data-tag="todo"`+v(t,r)+`>`+n(e.trim())+`</div>`}var v=(e,t)=>(/^\d{4}-\d\d-\d\d$/.test(e)?` data-due="`+e+`"`:``)+(t?` data-priority="1"`:``);function y(e,t,n,r){let i=0;return e.replace(/<(div|li|p|h[1-3])([^>]*\bdata-tag="(\w+)"[^>]*)>/gi,(e,a,o,s)=>i++!==t||s!==`todo`?e:`<`+a+o.replace(/\s+data-(due|priority)="[^"]*"/g,``)+v(n,r)+`>`)}function b(e,t=new Date){let n=e=>e.replace(/([\\;,])/g,`\\$1`).replace(/\r\n?|\n/g,`\\n`),r=[`BEGIN:VCALENDAR`,`VERSION:2.0`,`PRODID:-//XNTS//Aufgaben//DE`],i=t.toISOString().replace(/[-:]|\.\d{3}/g,``);for(let t of e)t.due&&/^\d{4}-\d\d-\d\d$/.test(t.due)&&r.push(`BEGIN:VEVENT`,`UID:`+n(t.id)+`@xnts.local`,`DTSTAMP:`+i,`DTSTART;VALUE=DATE:`+t.due.replaceAll(`-`,``),`SUMMARY:`+n(t.text),`DESCRIPTION:`+n(t.path),`END:VEVENT`);return[...r,`END:VCALENDAR`,``].join(`\r
`)}var x={Vorlesung:`# Vorlesung
## Thema

## Kernaussagen

## Offene Fragen
- [ ] Nachschlagen

## Zusammenfassung`,Aufgaben:`# Aufgaben
- [ ] Erste Aufgabe
- [ ] Zweite Aufgabe
- [ ] Dritte Aufgabe`,Woche:`# Wochenplan
## Montag
- [ ] Ziel
## Dienstag
- [ ] Ziel
## Mittwoch
- [ ] Ziel
## Donnerstag
- [ ] Ziel
## Freitag
- [ ] Ziel
## Wochenende
- [ ] Ziel`,Besprechung:`# Besprechung
## Teilnehmende

## Tagesordnung

## Beschlüsse

## Nächste Schritte
- [ ] Aufgabe`,Versuch:`# Versuchsprotokoll
## Ziel

## Material und Aufbau

## Messwerte

## Auswertung

## Fehlerquellen`,Lernen:`# Lernzettel
## Begriff

## Definition

## Beispiel

- [ ] Ohne Hilfe erklären
- [ ] Wiederholen`},S=`xnts-writing-templates`,C=`xnts-writing-archive`;function w(e=S){try{let t=JSON.parse(localStorage.getItem(e)||`[]`);if(Array.isArray(t))return t.filter(e=>Array.isArray(e)&&e.length===2&&e.every(e=>typeof e==`string`))}catch{}return[]}function T(e){return e.split(/\r?\n/).map(e=>{let t=/^(#{1,3})\s+(.+)/.exec(e);if(t){let e=t[1].length;return`<h`+e+`>`+n(t[2])+`</h`+e+`>`}let r=/^#(important|question|definition|contact|idea|remember)\s+(.+)/i.exec(e);if(r)return`<div data-tag="`+(r[1].toLowerCase()===`important`?`star`:r[1].toLowerCase())+`">`+n(r[2])+`</div>`;let i=/^(?:[-*] )?\[([ xX])\]\s+(.+)/.exec(e);return i?_(i[2],``,!1).replace(`data-tag="todo"`,i[1]==` `?`data-tag="todo"`:`data-tag="todo" data-done="1"`):`<div>`+(n(e)||`<br>`)+`</div>`}).join(``)}var E=o(),D=t();function O({title:e,children:t,close:n}){return(0,E.createPortal)((0,D.jsx)(`div`,{role:`dialog`,"aria-modal":`true`,"aria-label":e,className:`xnts-desk-modal xn-modal`,onKeyDown:e=>{e.key===`Escape`&&n(),e.stopPropagation()},onPointerDown:e=>{e.target===e.currentTarget&&n()},children:(0,D.jsxs)(`div`,{className:`xnts-desk-modal__card xnts-pop`,children:[(0,D.jsxs)(`header`,{className:`xnts-desk-modal__head`,children:[(0,D.jsx)(`b`,{children:e}),(0,D.jsx)(`button`,{type:`button`,"aria-label":`Schließen`,onClick:n,children:`✕`})]}),t]})}),document.body)}function k({name:e,count:t,folders:n,save:r,close:i}){let[a,o]=(0,s.useState)(``),[c,l]=(0,s.useState)(!1),[u,d]=(0,s.useState)(``);return(0,D.jsx)(O,{title:`Ordner zusammenführen`,close:()=>{c||i()},children:(0,D.jsxs)(`div`,{className:`xn-form`,children:[(0,D.jsxs)(`p`,{children:[`Alle direkten Einträge aus „`,e,`“ (`,t,`) werden im Ziel hinten angefügt. Unterordner bleiben zusammen. Einträge mit gleichem Namen bleiben getrennt.`]}),(0,D.jsx)(`div`,{className:`xn-filters`,children:(0,D.jsxs)(`select`,{"aria-label":`Zielordner`,disabled:c,value:a,onChange:e=>o(e.target.value),children:[(0,D.jsx)(`option`,{value:``,children:`Zielordner auswählen …`}),n.map(e=>(0,D.jsx)(`option`,{value:e.id,children:e.path},e.id))]})}),(0,D.jsx)(`small`,{children:`Der ursprüngliche Ordner kommt als unabhängige Kopie in den Papierkorb. Beim Wiederherstellen bleiben die verschobenen Einträge im Ziel erhalten.`}),u&&(0,D.jsx)(`small`,{role:`alert`,children:u}),(0,D.jsxs)(`div`,{className:`xn-filters`,children:[(0,D.jsx)(`button`,{disabled:c,onClick:i,children:`Abbrechen`}),(0,D.jsx)(`button`,{disabled:c||!a,className:`xn-primary`,onClick:async()=>{l(!0);try{await r(a),i()}catch{d(`Zusammenführen fehlgeschlagen. Speicherplatz und Anhänge prüfen.`),l(!1)}},children:c?`Sicherung läuft …`:`Sichern und zusammenführen`})]})]})})}function A({name:e,initial:t,save:n,close:r}){let[i,a]=(0,s.useState)(t);return(0,D.jsx)(O,{title:`Textvorlage · `+e,close:r,children:(0,D.jsxs)(`div`,{className:`xn-form`,children:[(0,D.jsx)(`small`,{children:`Gilt nur für neue Notizen direkt in diesem Ordner. Bestehende Seiten, Papier und Unterordner bleiben unverändert.`}),(0,D.jsx)(`div`,{className:`xn-filters`,children:(0,D.jsxs)(`select`,{"aria-label":`Vorlage für neue Notizen`,value:``,onChange:e=>{e.target.value&&a(e.target.value)},children:[(0,D.jsx)(`option`,{value:``,children:`Vorlage auswählen …`}),[...Object.entries(x),...w()].map(([e,t],n)=>(0,D.jsx)(`option`,{value:t,children:e},n))]})}),(0,D.jsxs)(`label`,{children:[`Starttext`,(0,D.jsx)(`textarea`,{value:i,onChange:e=>a(e.target.value),rows:8,maxLength:1e4})]}),(0,D.jsx)(`small`,{children:`# Überschrift · ## Abschnitt · - [ ] Aufgabe`}),(0,D.jsxs)(`div`,{className:`xn-filters`,children:[(0,D.jsx)(`button`,{onClick:()=>n(``),children:`Neue Seiten leer starten`}),(0,D.jsx)(`button`,{className:`xn-primary`,disabled:!i.trim()||i.length>1e4,onClick:()=>n(i),children:`Als Standard speichern`})]})]})})}var j=[[`Leer`,``],[`Studium`,`Vorlesungen
Übungen
Prüfung`],[`Projekt`,`Übersicht
Aufgaben
Besprechungen
Material`],[`Woche`,`Montag
Dienstag
Mittwoch
Donnerstag
Freitag
Wochenende`]];function M({create:e,close:t}){let[n,r]=(0,s.useState)(``),[i,a]=(0,s.useState)(``);return(0,D.jsx)(O,{title:`Neues Notizbuch`,close:t,children:(0,D.jsxs)(`form`,{className:`xn-form`,onSubmit:t=>{t.preventDefault(),n.trim()&&e(n.trim(),i.split(`
`).map(e=>e.trim()).filter(Boolean))},children:[(0,D.jsxs)(`label`,{children:[`Name`,(0,D.jsx)(`input`,{autoFocus:!0,placeholder:`z. B. Elektrotechnik`,value:n,onChange:e=>r(e.target.value),maxLength:160})]}),(0,D.jsx)(`div`,{className:`xn-filters`,children:j.map(([e,t])=>(0,D.jsx)(`button`,{type:`button`,"aria-pressed":i===t,onClick:()=>a(t),children:e},e))}),(0,D.jsxs)(`label`,{children:[`Abschnitte · ein Name je Zeile`,(0,D.jsx)(`textarea`,{rows:5,value:i,onChange:e=>a(e.target.value),maxLength:2400,placeholder:`Optional. Du kannst später weitere hinzufügen.`})]}),(0,D.jsxs)(`div`,{className:`xn-filters`,children:[(0,D.jsx)(`button`,{type:`button`,onClick:t,children:`Abbrechen`}),(0,D.jsx)(`button`,{className:`xn-primary`,disabled:!n.trim(),children:`Notizbuch anlegen`})]})]})})}function N({nodes:e,pathOf:t,open:n,close:r}){return(0,D.jsx)(O,{title:`Favoriten`,close:r,children:(0,D.jsxs)(`div`,{className:`xnts-desk-modal__list`,children:[!e.length&&(0,D.jsx)(`p`,{className:`xnts-desk-modal__empty`,children:`Öffne das Menü einer Notiz oder eines Ordners und wähle „Als Favorit merken“.`}),e.map(e=>(0,D.jsxs)(`button`,{className:`xnts-desk-hit`,onClick:()=>n(e),children:[(0,D.jsxs)(`b`,{children:[`★ `,e.name]}),(0,D.jsx)(`small`,{children:t(e.id)})]},e.id))]})})}function P({groups:e,restore:t,close:n}){return(0,D.jsxs)(O,{title:`Papierkorb`,close:n,children:[(0,D.jsx)(`small`,{children:`Hier bleiben Einträge erhalten. Fehlt der ursprüngliche Ordner, kommen sie beim Wiederherstellen auf die oberste Ebene.`}),(0,D.jsxs)(`div`,{className:`xnts-desk-modal__list`,children:[!e.length&&(0,D.jsx)(`p`,{className:`xnts-desk-modal__empty`,children:`Der Papierkorb ist leer.`}),e.map(e=>(0,D.jsxs)(`div`,{className:`xn-filters`,children:[(0,D.jsxs)(`div`,{style:{flex:1,overflowWrap:`anywhere`},children:[e.title,(0,D.jsx)(`br`,{}),(0,D.jsxs)(`small`,{children:[new Date(e.at).toLocaleDateString(`de-DE`),` · `,e.items.length,` `,e.items.length===1?`Eintrag`:`Einträge`]})]}),(0,D.jsx)(`button`,{onClick:()=>t(e),children:`Wiederherstellen`})]},e.root))]})]})}export{_ as S,l as _,N as a,y as b,T as c,w as d,c as f,f as g,h,A as i,S as l,g as m,k as n,P as o,b as p,M as r,C as s,O as t,x as u,d as v,m as x,u as y};