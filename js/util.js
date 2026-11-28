'use strict';
const app=document.getElementById('app');
const root=document.documentElement;
const KEY='muro-de-boxes-v1';

/* ---------- utilidades ---------- */
// azar del juego: una sola fuente, sustituible para pruebas con resultados reproducibles (setRandom).
// Los sonidos usan Math.random aparte, así no cambian los resultados.
let RNG=Math.random;
function setRandom(fn){RNG=fn||Math.random;}
const rnd=()=>RNG();
const rand=(a,b)=>a+rnd()*(b-a);
const randInt=(a,b)=>Math.floor(a+rnd()*(b-a+1));
const pick=a=>a[Math.floor(rnd()*a.length)];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const gauss=()=>{let u=0,v=0;while(!u)u=rnd();while(!v)v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num=(x,d=1)=>x.toFixed(d).replace('.',',');
const fmtM=x=>(x<0?'−':'')+num(Math.abs(x),1)+' M€';
const fmtLap=s=>{if(!isFinite(s))return '—';const m=Math.floor(s/60);return m+':'+(s-m*60).toFixed(3).padStart(6,'0').replace('.',',');};
const $=s=>document.querySelector(s);
