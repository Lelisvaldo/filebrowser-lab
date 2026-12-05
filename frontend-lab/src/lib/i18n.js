// Idioma da interface. O português é o texto de origem (e a chave); o inglês fica em en.js.
// Texto sem tradução aparece em português. A escolha fica salva neste navegador.
import { ref } from "vue";
import { EN } from "./en";

const KEY = "lab.lang";
let saved = "";
try { saved = localStorage.getItem(KEY) || ""; } catch (_e) { /* sem armazenamento */ }

export const lang = ref(saved === "en" ? "en" : "pt");
const apply = () => { try { document.documentElement.lang = lang.value === "en" ? "en" : "pt-BR"; } catch (_e) { /* fora do navegador */ } };
apply();

export function setLang(v) {
  lang.value = v === "en" ? "en" : "pt";
  try { localStorage.setItem(KEY, lang.value); } catch (_e) { /* só vale até fechar */ }
  apply();
}

export function t(text, vars) {
  const out = (lang.value === "en" && EN[text]) || text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : out;
}
