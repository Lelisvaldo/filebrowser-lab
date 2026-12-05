<script setup>
import { t as tr } from "@/lib/i18n";
import { ref, computed, watch, watchEffect, onMounted, onBeforeUnmount, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@/components/Icon.vue";
import { iconForSource, hueOf } from "@/lib/sourceIcons";
import ItemMenu from "@/components/ItemMenu.vue";
import FileViewer from "@/components/FileViewer.vue";
import * as filesApi from "@/api/files";
import * as cloudApi from "@/api/cloud";
import { brandOf } from "@/lib/cloudBrands";
import { app, ui, setUi, page, status, hideStatus, canIn, toast, toastError, refreshSources } from "@/store/app";
import { askText, askConfirm, pickFolder } from "@/store/dialogs";
import { enqueueUploads, onTransferDone, noteDownload, trackedMoveCopy } from "@/store/transfers";
import { kindOf, iconKey, hueClass } from "@/lib/fileTypes";
import { crumbs, ext, join, parent, routeFor } from "@/lib/paths";
import { bytes, date } from "@/lib/format";
import { filesFromDrop, filesFromInput } from "@/lib/useDrop";
import { shareItem } from "@/lib/share";
import { clip, setClip, clearClip } from "@/store/clipboard";
import { refreshTrash } from "@/store/trash";
import { deleteNotice } from "@/lib/trashInfo";
import { moveReason } from "@/lib/moveReason";
import { nativeShare, nativeItems, isApp, pickItems } from "@/store/native";
import { stage, addStage, clearStage, hasPcPicker } from "@/store/stage";
import PcPicker from "@/components/PcPicker.vue";
import FolderStyle from "@/components/FolderStyle.vue";
import * as arcApi from "@/api/archive";
import * as officeApi from "@/api/office";
import { folderLook, isPinned, togglePin } from "@/lib/folderPrefs";
import { startDrag, isLabDrag, dropInto } from "@/store/dnd";

const route = useRoute();
const router = useRouter();

const source = computed(() => String(route.params.source || ""));
const rest = computed(() => String(route.params.rest || ""));
const isFile = computed(() => rest.value !== "" && !rest.value.endsWith("/"));
const fullPath = computed(() => "/" + rest.value);
const dirPath = computed(() => (isFile.value ? parent(fullPath.value) : fullPath.value));

const data = ref(null);
const loading = ref(true);
const error = ref("");
const sel = ref(new Set());
let lastIdx = -1;
const menu = ref(null);
const dragging = ref(false);
let dragDepth = 0;
const pageEl = ref(null);
const cursor = ref(-1);
const mq = ref(null);
const styleFor = ref(null);
const dropKey = ref("");
const isGrid = computed(() => ui.view === "grid" || ui.view === "gallery");
const isList = computed(() => ui.view === "list" || ui.view === "compact");
const fIcon = (it) => (it.type === "directory" ? folderLook(source.value, it.path).icon : iconKey(kindOf(it)));
const fCls = (it) => (it.type === "directory" ? folderLook(source.value, it.path).cls : hueClass(kindOf(it), source.value));
function onDragStart(it, e) { startDrag(e, source.value, targets(it)); }
function dirOver(it, e) { if (it.type === "directory" && isLabDrag(e) && !sel.value.has(it.path)) { e.preventDefault(); dropKey.value = it.path; } }
async function dirDrop(it, e) { dropKey.value = ""; if (it.type !== "directory" || !isLabDrag(e)) return; e.preventDefault(); e.stopPropagation(); await dropInto(e, source.value, it.path); }
async function crumbDrop(path, e) { dropKey.value = ""; if (!isLabDrag(e)) return; e.preventDefault(); e.stopPropagation(); await dropInto(e, source.value, path); }
function crumbOver(path, e) { if (isLabDrag(e)) { e.preventDefault(); dropKey.value = "c:" + path; } }
const totalSize = computed(() => items.value.reduce((s, i) => s + (i.size || 0), 0));
const usePct = (it) => (totalSize.value > 0 ? (it.size || 0) / totalSize.value : 0);
const maxSize = computed(() => Math.max(1, ...items.value.map((i) => i.size || 0)));
const stageInput = ref(null);
const stageFolderInput = ref(null);
const upBox = ref(false); // caixa "Enviar" no computador: solte pastas e arquivos juntos, ou clique para escolher
let autoSend = false;
const pcRoot = ref(null); // pasta-base escolhida na janela nativa; abre o explorador com caixinhas
let pcSend = true;
async function openPc(send) {
  pcSend = send;
  try { pcRoot.value = await window.showDirectoryPicker({ id: "lab-enviar", mode: "read" }); }
  catch (e) { if (e?.name !== "AbortError") { if (send) upBox.value = true; else stageInput.value?.click(); } }
}
function onPcDone(items) { pcRoot.value = null; addStage(items); if (pcSend) stage.send++; }

// Raiz de Nuvens e de Pendrives: só lista pontos de montagem (conexões de nuvem, pendrives); não se cria, move nem apaga nada aqui.
const mountRoot = computed(() => ["Nuvens", "Pendrives"].includes(source.value) && !dirPath.value.split("/").filter(Boolean).length);
const canCreate = computed(() => !mountRoot.value && canIn(source.value, "create"));
const canModify = computed(() => !mountRoot.value && canIn(source.value, "modify"));
const canDelete = computed(() => !mountRoot.value && canIn(source.value, "delete"));
const canDownload = computed(() => canIn(source.value, "download"));
const folderName = computed(() => (dirPath.value === "/" ? source.value : dirPath.value.split("/").filter(Boolean).pop()));

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
const items = computed(() => {
  const list = [...(data.value?.items || [])].filter((i) => !i.hidden || app.user?.showHidden);
  const dir = ui.sortAsc ? 1 : -1;
  list.sort((a, b) => {
    const da = a.type === "directory", db = b.type === "directory";
    if (da !== db) return da ? -1 : 1;
    let r;
    if (ui.sortBy === "size") r = (a.size || 0) - (b.size || 0);
    else if (ui.sortBy === "modified") r = new Date(a.modified) - new Date(b.modified);
    else r = collator.compare(a.name, b.name);
    return r * dir || collator.compare(a.name, b.name);
  });
  return list;
});

const openFile = computed(() => (isFile.value && data.value ? items.value.find((i) => i.path === fullPath.value) || data.value.items?.find((i) => i.path === fullPath.value) : null));
const siblingsFiles = computed(() => items.value.filter((i) => i.type !== "directory"));
const selected = computed(() => items.value.filter((i) => sel.value.has(i.path)));

async function load(quiet = false) {
  if (!quiet) { loading.value = true; error.value = ""; }
  try {
    data.value = await filesApi.list(source.value, dirPath.value);
    sel.value = new Set([...sel.value].filter((p) => data.value.items.some((i) => i.path === p)));
  } catch (e) {
    if (!quiet) { data.value = null; error.value = e.status === 404 ? "Esta pasta não existe." : e.status === 403 ? "Você não tem acesso a esta pasta." : e.message; }
  } finally {
    loading.value = false;
  }
}

watch([source, dirPath], () => { sel.value = new Set(); lastIdx = -1; void load(); }, { immediate: true });
watch([folderName], () => { page.title = folderName.value; }, { immediate: true });

const fileRoute = (it) => routeFor(source.value, it.path).replace(/\/$/, "");
function open(it) {
  if (it.type === "directory") router.push(routeFor(source.value, it.path));
  else router.push(fileRoute(it));
}
const closeViewer = () => router.push(routeFor(source.value, dirPath.value));

// ---- seleção ----
function toggle(it, idx, e) {
  const s = new Set(sel.value);
  if (e?.shiftKey && lastIdx >= 0) {
    const [a, b] = [Math.min(lastIdx, idx), Math.max(lastIdx, idx)];
    for (let k = a; k <= b; k++) s.add(items.value[k].path);
  } else if (s.has(it.path)) s.delete(it.path);
  else s.add(it.path);
  lastIdx = idx;
  sel.value = s;
}
let suppressClick = false;
function rowClick(it, idx, e) {
  if (suppressClick) return;
  cursor.value = idx;
  if (e.ctrlKey || e.metaKey || e.shiftKey || sel.value.size) toggle(it, idx, e);
  else open(it);
}
function selectAll() { sel.value = sel.value.size === items.value.length ? new Set() : new Set(items.value.map((i) => i.path)); }
const clearSel = () => { sel.value = new Set(); };

// ---- ações ----
function targets(it) { return it && !sel.value.has(it.path) ? [it] : selected.value; }

async function doRename(it) {
  const name = await askText({ title: "Renomear", label: "Novo nome", value: it.name, confirm: "Renomear", extra: { selectBase: it.type !== "directory" } });
  if (!name || name === it.name) return;
  try {
    await filesApi.moveCopy([{ fromSource: source.value, from: it.path, toSource: source.value, to: join(dirPath.value, name, it.type === "directory") }], "move");
    toast("Renomeado.");
    clearSel();
    await load(true);
  } catch (e) { toast(moveErr(e), "err", 6000); }
}

// o servidor devolve um JSON técnico quando algo falha ao mover/copiar; mostra só o motivo, em português
function moveErr(e) {
  let m = "";
  try { const j = JSON.parse(e.message); m = (j.failed && j.failed[0] && j.failed[0].message) || ""; } catch (_e) { m = (e && e.message) || ""; }
  return moveReason(m) || String(e);
}
async function doMoveCopy(list, action) {
  let dest, same;
  for (;;) {
    dest = await pickFolder({ title: action === "move" ? "Mover para…" : "Copiar para…", extra: { source: source.value, path: dirPath.value, verb: action === "move" ? "Mover" : "Copiar", names: list.map((i) => ({ name: i.name, dir: i.type === "directory" })) } });
    if (!dest) return;
    same = dest.source === source.value && dest.path.replace(/\/?$/, "/") === dirPath.value.replace(/\/?$/, "/");
    if (same && action === "copy") {
      // copiar na pasta de origem cria "nome (1)": avisa para dar chance de escolher outra pasta
      const ok = await askConfirm({ title: "Copiar na mesma pasta", message: "Vai ser criada uma cópia com novo nome nesta mesma pasta. Se não era essa a ideia, volte e escolha outra pasta.", confirm: "Criar cópia" });
      if (!ok) continue;
    }
    break;
  }
  if (same && action === "move") { toast("Os itens já estão nesta pasta.", "info"); return; }
  try {
    // nome repetido no destino vira "nome (2)"; nunca sobrescreve
    const res = await trackedMoveCopy(list.map((i) => ({ fromSource: source.value, from: i.path, toSource: dest.source, to: join(dest.path, i.name, i.type === "directory") })), action, { rename: true });
    const failed = res?.failed?.length || 0;
    if (failed) toast(tr(action === "move" ? "{n} item(ns) não puderam ser movidos: " : "{n} item(ns) não puderam ser copiados: ", { n: failed }) + tr(moveReason(res.failed[0]?.message)), "err", 8000);
    else toast(action === "move" ? "Movido." : "Copiado.");
    clearSel();
    await load(true);
    void refreshSources();
  } catch (e) { toast(moveErr(e), "err", 6000); }
}

async function doDelete(list) {
  const msg = list.length === 1 ? tr('"{name}" será apagado.', { name: list[0].name }) : tr("{n} itens serão apagados.", { n: list.length });
  const nt = deleteNotice(source.value, list[0].path);
  const ok = await askConfirm({ title: nt.permanent ? "Apagar" : "Mover para a lixeira", message: msg + " " + nt.text, confirm: nt.permanent ? "Apagar" : "Apagar", danger: nt.permanent });
  if (!ok) return;
  try {
    await filesApi.remove(list.map((i) => ({ source: source.value, path: i.path })));
    toast(nt.permanent ? "Apagado." : "Apagado. Está na Lixeira.");
    void refreshTrash();
    clearSel();
    if (isFile.value) closeViewer();
    await load(true);
    void refreshSources();
  } catch (e) { toastError(e); }
}

async function doZip(list) {
  const base = list.length === 1 ? list[0].name.replace(/\.[^.]+$/, "") : folderName.value;
  const name = await askText({ title: "Compactar (.zip, .7z ou .tar)", label: "Nome do arquivo", value: base + ".zip", confirm: "Compactar" });
  if (!name) return;
  try {
    if (/\.(7z|tar)$/i.test(name)) await arcApi.create({ source: source.value, dir: dirPath.value, name, items: list.map((i) => i.name) });
    else await filesApi.archive(source.value, list.map((i) => i.path), join(dirPath.value, name.endsWith(".zip") ? name : name + ".zip", false));
    toast("Arquivo compactado.");
    clearSel();
    await load(true);
    void refreshSources();
  } catch (e) { toastError(e); }
}

async function doUnzip(it) {
  try {
    await filesApi.unarchive(source.value, it.path, dirPath.value);
    toast("Extraído nesta pasta.");
    await load(true);
    void refreshSources();
  } catch (e) { toastError(e); }
}
const isArchive = (it) => /\.(zip|tar|tar\.gz|tgz|gz)$/i.test(it.name);

function doDownload(list) {
  const paths = list.map((i) => i.path);
  const archive = list.length > 1 || list[0].type === "directory";
  const a = document.createElement("a");
  a.href = filesApi.downloadUrl(source.value, paths, { archive });
  a.download = archive ? (list.length === 1 ? list[0].name : folderName.value) + ".zip" : list[0].name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  noteDownload(a.download, list.reduce((s, i) => s + (i.size || 0), 0));
}

async function newFolder() {
  const name = await askText({ title: "Nova pasta", label: "Nome da pasta", confirm: "Criar" });
  if (!name) return;
  try { await filesApi.mkdir(source.value, join(dirPath.value, name, true)); toast("Pasta criada."); await load(true); } catch (e) { toastError(e); }
}
async function newFile() {
  const name = await askText({ title: "Novo arquivo", label: "Nome do arquivo", value: "novo.txt", confirm: "Criar", extra: { selectBase: true } });
  if (!name) return;
  try { await filesApi.writeText(source.value, join(dirPath.value, name, false), ""); await load(true); router.push(routeFor(source.value, join(dirPath.value, name, false)).replace(/\/$/, "")); } catch (e) { toastError(e); }
}

async function startUpload(all) {
  const dirs = all.filter((f) => f.dir).map((f) => f.rel);
  const files = all.filter((f) => !f.dir);
  if (!files.length && !dirs.length) return;
  if (!canCreate.value) { toast("Você não tem permissão para enviar aqui.", "err"); return; }
  const names = new Set((data.value?.items || []).map((i) => i.name));
  const clash = files.filter((f) => names.has(f.rel.split("/")[0]));
  let overwrite = false;
  let list = files;
  if (clash.length) {
    const ok = await askConfirm({ title: "Já existem itens com esse nome", message: tr("{n} nome(s) já existem nesta pasta. Substituir?", { n: new Set(clash.map((f) => f.rel.split("/")[0])).size }), confirm: "Substituir" });
    if (ok) overwrite = true;
    else { const skip = new Set(clash); list = files.filter((f) => !skip.has(f)); }
  }
  // recria no servidor a estrutura de pastas (inclusive as vazias), das mais rasas para as mais fundas
  if (dirs.length) {
    for (const d of [...new Set(dirs)].sort((a, b) => a.split("/").length - b.split("/").length)) {
      try { await filesApi.mkdir(source.value, join(dirPath.value, d, true)); } catch (_e) { /* já existe */ }
    }
    await load(true);
  }
  if (!list.length) return;
  enqueueUploads(source.value, dirPath.value, list, { overwrite });
}
// "+ Arquivos" / "Arquivos…" e "+ Pasta" / "Pasta…" (computador): acrescentam à lista de envio. No app Android há uma tela só.
watch(() => stage.askFiles, () => { if (isApp) pickItems(); else if (hasPcPicker) openPc(false); else stageInput.value?.click(); });
watch(() => stage.askFolder, () => { if (isApp) pickItems(); else stageFolderInput.value?.click(); });
function onStagePick(e) {
  addStage(filesFromInput(e.target));
  e.target.value = "";
  if (autoSend) { autoSend = false; upBox.value = false; stage.send++; }
}
function boxPick(folder) { autoSend = true; (folder ? stageFolderInput : stageInput).value?.click(); }
// no app, ao confirmar a tela de seleção o envio começa para a pasta aberta
const onPicked = () => { stage.send++; };
onMounted(() => { window.addEventListener("labpicked", onPicked); window.addEventListener("paste", onPaste); });
onBeforeUnmount(() => { window.removeEventListener("labpicked", onPicked); window.removeEventListener("paste", onPaste); });

// "Enviar para esta pasta": junta o que está na lista (do computador) com o que veio do celular
watch(() => stage.send, async () => {
  if (!canCreate.value) return;
  const all = [...stage.items, ...nativeItems(), ...nativeShare.dirs.map((rel) => ({ dir: true, rel }))];
  await startUpload(all);
  clearStage();
});

// ---- arrastar e soltar ----
function dragEnter(e) { if (e.dataTransfer?.types?.includes("Files")) { dragDepth++; dragging.value = true; } }
function dragLeave() { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dragging.value = false; }
async function drop(e) {
  dragDepth = 0; dragging.value = false; upBox.value = false;
  if (!e.dataTransfer?.types?.includes("Files")) return;
  e.preventDefault();
  await startUpload(await filesFromDrop(e.dataTransfer));
}

// ---- menu de contexto ----
function menuFor(it) {
  const one = targets(it).length === 1;
  const t = targets(it);
  const e = [{ id: "open", icon: it.type === "directory" ? "folderopen" : "open", label: "Abrir" }];
  if (canDownload.value) e.push({ id: "download", icon: "download", label: "Baixar" });
  e.push({ sep: true });
  if (canModify.value && one) e.push({ id: "rename", icon: "edit", label: "Renomear" });
  if (canCreate.value) e.push({ id: "copy", icon: "copy", label: "Copiar para…" });
  if (canModify.value) e.push({ id: "move", icon: "move", label: "Mover para…" });
  if (canCreate.value) e.push({ id: "zip", icon: "zip", label: "Compactar…" });
  if (canCreate.value && one && isArchive(it)) e.push({ id: "unzip", icon: "zip", label: "Extrair aqui" });
  if (canCreate.value && one && it.type !== "directory") for (const to of officeApi.convertTargets(ext(it.name))) e.push({ id: "conv:" + to, icon: "transfer", label: "Converter para " + to.toUpperCase() });
  if (one) e.push({ id: "share", icon: "share", label: "Compartilhar" });
  if (one && it.type === "directory") { e.push({ sep: true }); e.push({ id: "style", icon: "star", label: "Personalizar pasta…" }); e.push({ id: "pin", icon: "link", label: isPinned(source.value, it.path) ? "Tirar do menu lateral" : "Fixar no menu lateral" }); }
  if (canDelete.value) { e.push({ sep: true }); e.push({ id: "delete", icon: "trash", label: t.length > 1 ? tr("Apagar {n} itens", { n: t.length }) : "Apagar", danger: true }); }
  return e;
}
function showMenu(it, ev) {
  ev.preventDefault();
  ev.stopPropagation();
  const r = ev.currentTarget?.getBoundingClientRect?.();
  const x = ev.clientX || (r ? r.right - 8 : 100);
  const y = ev.clientY || (r ? r.bottom : 100);
  menu.value = { it, x, y, entries: menuFor(it) };
}
function moreMenu(ev) {
  const r = ev.currentTarget.getBoundingClientRect();
  const entries = menuFor(selected.value[0]).filter((e) => !["open", "download", "delete"].includes(e.id));
  const clean = entries.filter((e, i, a) => !(e.sep && (i === 0 || i === a.length - 1 || a[i - 1].sep)));
  menu.value = { it: selected.value[0], x: r.left, y: r.bottom + 4, entries: clean };
}
async function doConvert(it, to) {
  toast(tr("Convertendo {name} para {ext}…", { name: it.name, ext: to.toUpperCase() }));
  try {
    const r = await officeApi.convert(source.value, it.path, to);
    toast(tr("Cópia criada: ") + r.name);
    window.dispatchEvent(new Event("lab:refresh"));
    void load();
  } catch (e) { toastError(e); }
}
function menuPick(id) {
  const it = menu.value.it;
  const list = targets(it);
  menu.value = null;
  if (id === "open") open(it);
  else if (id === "download") doDownload(list);
  else if (id === "rename") void doRename(it);
  else if (id === "copy") void doMoveCopy(list, "copy");
  else if (id === "move") void doMoveCopy(list, "move");
  else if (id === "zip") void doZip(list);
  else if (id === "unzip") void doUnzip(it);
  else if (id.startsWith("conv:")) void doConvert(it, id.slice(5));
  else if (id === "share") void shareItem(source.value, it);
  else if (id === "style") styleFor.value = it;
  else if (id === "pin") { togglePin(source.value, it.path, it.name); toast(isPinned(source.value, it.path) ? "Fixada no menu lateral." : "Removida do menu lateral."); }
  else if (id === "delete") void doDelete(list);
}

// ---- teclado (estilo Explorer) ----
function gridCols() {
  const g = pageEl.value?.querySelector(".fgrid");
  return g ? Math.max(1, getComputedStyle(g).gridTemplateColumns.split(" ").length) : 1;
}
function moveCursor(to, e) {
  const n = items.value.length;
  if (!n) return;
  to = Math.max(0, Math.min(n - 1, to));
  const from = cursor.value < 0 ? 0 : cursor.value;
  cursor.value = to;
  if (e.shiftKey) {
    const anchor = lastIdx >= 0 ? lastIdx : from;
    const [a, b] = [Math.min(anchor, to), Math.max(anchor, to)];
    sel.value = new Set(items.value.slice(a, b + 1).map((i) => i.path));
  } else if (!(e.ctrlKey || e.metaKey)) {
    sel.value = new Set([items.value[to].path]);
    lastIdx = to;
  }
  nextTick(() => pageEl.value?.querySelector(`[data-idx="${to}"]`)?.scrollIntoView({ block: "nearest" }));
}
async function paste() {
  if (!clip.items.length || !canCreate.value) return;
  const action = clip.mode === "cut" ? "move" : "copy";
  const dir = dirPath.value.replace(/\/?$/, "/");
  // recortar e colar na mesma pasta não muda nada: avisa em vez de fingir que moveu
  const list = action === "move" ? clip.items.filter((i) => !(clip.source === source.value && parent(i.path) === dir)) : clip.items;
  if (!list.length) { toast("Os itens já estão nesta pasta.", "info"); clearClip(); return; }
  const skipped = clip.items.length - list.length;
  try {
    const res = await trackedMoveCopy(list.map((i) => ({ fromSource: clip.source, from: i.path, toSource: source.value, to: join(dirPath.value, i.name, i.type === "directory") })), action, { rename: true });
    const failed = res?.failed?.length || 0;
    toast(failed ? tr("{n} item(ns) não puderam ser colados: ", { n: failed }) + tr(moveReason(res.failed[0]?.message)) : tr(action === "move" ? "Movido." : "Copiado.") + (skipped ? tr(" {n} já estava(m) nesta pasta.", { n: skipped }) : ""), failed ? "err" : "ok");
    if (action === "move") clearClip();
    await load(true);
    void refreshSources();
  } catch (e) { toastError(e); }
}
// Copiar/recortar dentro do site deixa um marcador de texto na área de transferência do sistema: assim, um Ctrl+V depois decide
// pelo mais recente (marcador = colar interno; arquivos = veio do Explorer) em vez de misturar com uma cópia antiga.
function markInternalClip() { try { navigator.clipboard?.writeText("filebrowser-lab: itens copiados (cole dentro do site)").catch(() => {}); } catch (_e) { /* sem permissão: segue só com o colar interno */ } }
async function onPaste(e) {
  if (/input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
  if (isFile.value) return;
  const dt = e.clipboardData;
  const hasFiles = dt && [...(dt.items || [])].some((i) => i.kind === "file");
  if (!hasFiles) { if (clip.items.length) { e.preventDefault(); void paste(); } return; }
  e.preventDefault();
  if (!canCreate.value) { toast("Não é possível enviar para esta pasta.", "err"); return; }
  const list = await filesFromDrop(dt); // mesmo leitor do arrastar e soltar: pastas viram estrutura, pastas vazias também
  if (!list.length) { toast("O navegador não entregou o que foi colado.", "err"); return; }
  const dirs = new Set(list.filter((i) => i.rel.includes("/") || i.dir).map((i) => i.rel.split("/")[0])).size;
  const files = list.filter((i) => !i.dir).length;
  toast(tr(dirs ? "Colado: {n} arquivo(s) em {d} pasta(s). Enviando…" : "Colado: {n} arquivo(s). Enviando…", { n: files, d: dirs }), "info");
  await startUpload(list);
}
function onKey(e) {
  if (/input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable) return;
  if (isFile.value) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key;
  const step = isGrid.value ? gridCols() : 1;
  if (mod && key.toLowerCase() === "a") { e.preventDefault(); sel.value = new Set(items.value.map((i) => i.path)); }
  else if (mod && key.toLowerCase() === "c" && selected.value.length) { e.preventDefault(); setClip("copy", source.value, selected.value); markInternalClip(); toast(`${selected.value.length} copiado(s). Cole com Ctrl+V.`); }
  else if (mod && key.toLowerCase() === "x" && selected.value.length && canModify.value) { e.preventDefault(); setClip("cut", source.value, selected.value); markInternalClip(); toast(`${selected.value.length} recortado(s). Cole com Ctrl+V.`); }
  else if (mod && key.toLowerCase() === "v") { /* o evento "paste" decide: arquivos do Explorer sobem; senão cola o que foi copiado no site */ }
  else if (key === "ArrowDown") { e.preventDefault(); moveCursor((cursor.value < 0 ? -step : cursor.value) + step, e); }
  else if (key === "ArrowUp") { e.preventDefault(); moveCursor((cursor.value < 0 ? 0 : cursor.value) - step, e); }
  else if (key === "ArrowRight" && isGrid.value) { e.preventDefault(); moveCursor(cursor.value + 1, e); }
  else if (key === "ArrowLeft" && isGrid.value) { e.preventDefault(); moveCursor(cursor.value - 1, e); }
  else if (key === "Home") { e.preventDefault(); moveCursor(0, e); }
  else if (key === "End") { e.preventDefault(); moveCursor(items.value.length - 1, e); }
  else if (key === " " && cursor.value >= 0) { e.preventDefault(); toggle(items.value[cursor.value], cursor.value, e); }
  else if (key === "Enter") {
    const it = selected.value.length === 1 ? selected.value[0] : cursor.value >= 0 ? items.value[cursor.value] : null;
    if (it) { e.preventDefault(); open(it); }
  }
  else if (key === "Backspace" && dirPath.value !== "/") { e.preventDefault(); router.push(routeFor(source.value, parent(dirPath.value))); }
  else if (key === "Delete" && selected.value.length && canDelete.value) void doDelete(selected.value);
  else if (key === "F2" && selected.value.length === 1 && canModify.value) void doRename(selected.value[0]);
  else if (key === "F5") { e.preventDefault(); void load(true); }
  else if (mod && e.shiftKey && key.toLowerCase() === "n" && canCreate.value) { e.preventDefault(); void newFolder(); }
  else if (key === "Escape") { clearSel(); cursor.value = -1; }
}

// ---- seleção arrastando o mouse (retângulo) ----
let mqStart = null;
let mqBase = null;
let mqMoved = false;
function mqDown(e) {
  if (e.button !== 0 || !pageEl.value) return;
  const t = e.target;
  if (!(e.ctrlKey || e.metaKey || e.shiftKey) && t.closest(".frow[data-path], .gcard[data-path]")) return;
  const inList = t.closest(".flist, .fgrid");
  const bg = t === pageEl.value || t.classList.contains("wrap") || t.classList.contains("foot-info");
  if ((!inList && !bg) || t.closest("button, a, input, select, textarea, .fhead, .ctx")) return;
  mqStart = { x: e.clientX, y: e.clientY };
  mqBase = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(sel.value) : new Set();
  mqMoved = false;
  window.addEventListener("mousemove", mqMove);
  window.addEventListener("mouseup", mqUp);
}
function mqMove(e) {
  const host = pageEl.value;
  if (!mqStart || !host) return;
  if (!mqMoved && Math.hypot(e.clientX - mqStart.x, e.clientY - mqStart.y) < 6) return;
  mqMoved = true;
  e.preventDefault();
  const hr = host.getBoundingClientRect();
  if (e.clientY > hr.bottom - 36) host.scrollTop += 18;
  else if (e.clientY < hr.top + 36) host.scrollTop -= 18;
  const x1 = Math.min(mqStart.x, e.clientX), x2 = Math.max(mqStart.x, e.clientX);
  const y1 = Math.min(mqStart.y, e.clientY), y2 = Math.max(mqStart.y, e.clientY);
  mq.value = { left: x1 - hr.left + host.scrollLeft, top: y1 - hr.top + host.scrollTop, width: x2 - x1, height: y2 - y1 };
  const hits = new Set(mqBase);
  host.querySelectorAll("[data-path]").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1) hits.add(el.dataset.path);
  });
  sel.value = hits;
}
function mqUp(e) {
  window.removeEventListener("mousemove", mqMove);
  window.removeEventListener("mouseup", mqUp);
  if (mqMoved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); }
  else if (mqStart && !e.ctrlKey && !e.shiftKey && (e.target === pageEl.value || e.target.classList?.contains("wrap"))) clearSel();
  mq.value = null;
  mqStart = null;
}

let off = null;
onMounted(() => {
  document.addEventListener("keydown", onKey);
  window.addEventListener("lab:refresh", onPullRefresh);
  off = onTransferDone((t) => { if (t.source === source.value && t.dir.startsWith(dirPath.value.replace(/\/$/, "") + "/") || t.source === source.value && t.dir === dirPath.value) void load(true); });
});
async function onPullRefresh() {
  // nuvens: o rclone guarda a lista de pastas; pede para esquecer antes de recarregar
  if (source.value === "Nuvens") { try { await cloudApi.refresh(); await new Promise((r) => setTimeout(r, 1800)); } catch (_e) { /* segue com a lista que há */ } }
  void load(true);
}
onBeforeUnmount(() => { window.removeEventListener("lab:refresh", onPullRefresh); document.removeEventListener("keydown", onKey); off && off(); hideStatus(); });

watchEffect(() => {
  const info = app.sources[source.value] || {};
  const list = items.value;
  const folders = list.filter((i) => i.type === "directory").length;
  Object.assign(status, {
    show: !!data.value && !error.value,
    label: "", used: Number(info.used) || 0, total: Number(info.total) || 0,
    count: list.length, folders, files: list.length - folders, noun: "itens",
    size: list.reduce((s, i) => s + (i.type === "directory" ? 0 : i.size || 0), 0),
    selCount: selected.value.length, selSize: selected.value.reduce((s, i) => s + (i.type === "directory" ? 0 : i.size || 0), 0),
  });
});

const sortIco = { name: "az", size: "usage", modified: "clock" };
const sortOpts = [["name:a", "Nome (A → Z)"], ["name:d", "Nome (Z → A)"], ["modified:d", "Mais recentes"], ["modified:a", "Mais antigos"], ["size:d", "Maiores"], ["size:a", "Menores"]];
function setSortOpt(v) { const [k, d] = v.split(":"); setUi({ sortBy: k, sortAsc: d === "a" }); }
const sortLabel = { name: "Nome", size: "Tamanho", modified: "Modificado" };
function sortBy(k) { setUi(ui.sortBy === k ? { sortAsc: !ui.sortAsc } : { sortBy: k, sortAsc: true }); }
const thumb = (it) => (it.hasPreview && ["image", "video"].includes(kindOf(it)) ? filesApi.previewUrl(source.value, it.path, it.modified) : "");
const crumbList = computed(() => crumbs(dirPath.value));
const headBrand = computed(() => brandOf(source.value, dirPath.value));
</script>

<template>
  <div ref="pageEl" class="page browse" @mousedown="mqDown" @dragenter="dragEnter" @dragleave="dragLeave" @dragover.prevent @drop="drop" @click="menu = null">
    <div class="wrap wide">
      <div class="phead">
        <div class="ph-t" :class="headBrand ? 'brand br-' + headBrand.key : hueOf(source)"><span class="ph-ico"><Icon :name="headBrand ? headBrand.icon : iconForSource(source)" /></span><h1>{{ folderName }}</h1></div>
        <div class="crumbs">
          <router-link to="/">{{ tr('Início') }}</router-link><span>/</span>
          <router-link :to="routeFor(source, '/')" :class="{ dropT: dropKey === 'c:/' }" @dragover="crumbOver('/', $event)" @dragleave="dropKey = ''" @drop="crumbDrop('/', $event)">{{ source }}</router-link>
          <template v-for="c in crumbList" :key="c.path"><span>/</span><router-link :to="routeFor(source, c.path)" :class="{ dropT: dropKey === 'c:' + c.path }" @dragover="crumbOver(c.path, $event)" @dragleave="dropKey = ''" @drop="crumbDrop(c.path, $event)">{{ c.name }}</router-link></template>
        </div>
      </div>

      <div class="tbar" :class="{ has: selected.length }">
        <template v-if="!selected.length">
          <button v-if="canCreate" class="btn pri" type="button" @click="isApp ? pickItems() : hasPcPicker ? openPc(true) : (upBox = true)" :title="tr('Enviar')" :aria-label="tr('Enviar')"><Icon name="upload" /><span class="lbl">{{ tr('Enviar') }}</span></button>
          <button v-if="canCreate" class="btn" type="button" @click="newFolder" :title="tr('Nova pasta')" :aria-label="tr('Nova pasta')"><Icon name="foldernew" /><span class="lbl">{{ tr('Nova pasta') }}</span></button>
          <button v-if="canCreate" class="btn" type="button" :title="tr('Novo arquivo de texto')" @click="newFile" :aria-label="tr('Novo arquivo')"><Icon name="file" /><span class="lbl">{{ tr('Novo arquivo') }}</span></button>
          <span class="sp"></span>
          <label v-if="isGrid" class="sortsel"><Icon name="sort" class="sd" /><Icon :name="sortIco[ui.sortBy] || 'az'" class="sm" /><select :value="ui.sortBy + ':' + (ui.sortAsc ? 'a' : 'd')" :aria-label="tr('Ordenar por')" @change="setSortOpt($event.target.value)"><option v-for="o in sortOpts" :key="o[0]" :value="o[0]">{{ tr(o[1]) }}</option></select></label>
          <div class="seg" role="group" :aria-label="tr('Modo de exibição')">
            <button :aria-pressed="ui.view === 'list'" :aria-label="tr('Lista')" :title="tr('Lista')" @click="setUi({ view: 'list' })"><Icon name="list" /></button>
            <button :aria-pressed="ui.view === 'compact'" :aria-label="tr('Compacto')" :title="tr('Compacto')" @click="setUi({ view: 'compact' })"><Icon name="table" /></button>
            <button :aria-pressed="ui.view === 'grid'" :aria-label="tr('Grade')" :title="tr('Grade')" @click="setUi({ view: 'grid' })"><Icon name="grid" /></button>
            <button :aria-pressed="ui.view === 'gallery'" :aria-label="tr('Galeria')" :title="tr('Galeria')" @click="setUi({ view: 'gallery' })"><Icon name="image" /></button>
          </div>
        </template>
        <template v-else>
          <button class="ib" :aria-label="tr('Limpar seleção')" :title="tr('Limpar seleção (Esc)')" @click="clearSel"><Icon name="dismiss" /></button>
          <b class="selcount">{{ selected.length }} selecionado{{ selected.length > 1 ? "s" : "" }}</b>
          <span class="sp"></span>
          <button v-if="canDownload" class="btn" @click="doDownload(selected)" :title="tr('Baixar')" :aria-label="tr('Baixar')"><Icon name="download" /><span class="lbl">{{ tr('Baixar') }}</span></button>
          <button v-if="canDelete" class="btn danger" @click="doDelete(selected)" :title="tr('Apagar')" :aria-label="tr('Apagar')"><Icon name="trash" /><span class="lbl">{{ tr('Apagar') }}</span></button>
          <button class="btn" :aria-label="tr('Mais ações')" aria-haspopup="menu" @click.stop="moreMenu($event)" title="Mais"><Icon name="more" /><span class="lbl">Mais</span></button>
        </template>
      </div>
      <input ref="stageInput" type="file" multiple hidden @change="onStagePick($event)" />
      <input ref="stageFolderInput" type="file" webkitdirectory hidden @change="onStagePick($event)" />

      <div v-if="loading" class="vazio">{{ tr('Carregando…') }}</div>
      <div v-else-if="error" class="vazio">{{ tr(error) }}</div>
      <div v-else-if="!items.length" class="vazio">{{ tr('Pasta vazia.') }}<span v-if="canCreate"> Arraste arquivos para cá ou use Enviar.</span></div>

      <div v-else-if="isList" class="flist" :class="{ compact: ui.view === 'compact' }" role="table" :aria-label="tr('Arquivos')">
        <div class="frow fhead hasbar" role="row">
          <button class="chk" :aria-label="tr(sel.size === items.length ? 'Desmarcar todos' : 'Selecionar todos')" @click="selectAll"><Icon :name="sel.size === items.length ? 'checkboxon' : 'checkbox'" /></button>
          <button class="fh" @click="sortBy('name')">{{ tr('Nome') }} <Icon v-if="ui.sortBy === 'name'" :name="ui.sortAsc ? 'up' : 'down'" /></button>
          <span :title="tr('Quanto cada item ocupa da pasta')"><Icon name="usage" /></span>
          <button class="fh hide-s" @click="sortBy('modified')">{{ tr('Modificado') }} <Icon v-if="ui.sortBy === 'modified'" :name="ui.sortAsc ? 'up' : 'down'" /></button>
          <button class="fh r" @click="sortBy('size')">{{ tr('Tamanho') }} <Icon v-if="ui.sortBy === 'size'" :name="ui.sortAsc ? 'up' : 'down'" /></button>
          <span></span>
        </div>
        <div v-for="(it, i) in items" :key="it.path" class="frow hasbar" :class="{ sel: sel.has(it.path), 'cur-row': cursor === i, dropT: dropKey === it.path }" :data-path="it.path" :data-idx="i" role="row" tabindex="0" draggable="true"
          @dragstart="onDragStart(it, $event)" @dragover="dirOver(it, $event)" @dragleave="dropKey = ''" @drop="dirDrop(it, $event)"
          @click="rowClick(it, i, $event)" @keydown.enter="open(it)" @contextmenu="showMenu(it, $event)">
          <button class="chk" :aria-label="tr('Selecionar ') + it.name" @click.stop="toggle(it, i, $event)"><Icon :name="sel.has(it.path) ? 'checkboxon' : fIcon(it)" :class="sel.has(it.path) ? '' : fCls(it)" /></button>
          <span class="n" :title="it.name">{{ it.name }}</span>
          <div class="bar" :class="{ cheio: usePct(it) > 0.25 }" :title="Math.round(usePct(it) * 100) + tr('% da pasta')"><i :style="{ width: ((it.size || 0) / maxSize) * 100 + '%' }"></i></div>
          <span class="m hide-s">{{ date(it.modified) }}</span>
          <span class="s">{{ it.type === "directory" ? "—" : bytes(it.size) }}</span>
          <button class="ib more" :aria-label="tr('Mais ações')" :title="tr('Mais ações')" @click.stop="showMenu(it, $event)"><Icon name="more" /></button>
        </div>
      </div>

      <div v-else class="fgrid" :class="{ gallery: ui.view === 'gallery' }">
        <div v-for="(it, i) in items" :key="it.path" class="gcard" :class="{ sel: sel.has(it.path), 'cur-row': cursor === i, dropT: dropKey === it.path }" :data-path="it.path" :data-idx="i" tabindex="0" draggable="true"
          @dragstart="onDragStart(it, $event)" @dragover="dirOver(it, $event)" @dragleave="dropKey = ''" @drop="dirDrop(it, $event)"
          @click="rowClick(it, i, $event)" @keydown.enter="open(it)" @contextmenu="showMenu(it, $event)">
          <button class="gchk" :aria-label="tr('Selecionar ') + it.name" @click.stop="toggle(it, i, $event)"><Icon :name="sel.has(it.path) ? 'checkboxon' : 'checkbox'" /></button>
          <div class="gthumb">
            <img v-if="thumb(it)" :src="thumb(it)" :alt="''" loading="lazy" @error="$event.target.remove()" />
            <Icon :name="fIcon(it)" :class="fCls(it)" />
          </div>
          <div class="gname" :title="it.name">{{ it.name }}</div>
          <div class="gmeta">{{ it.type === "directory" ? "Pasta" : bytes(it.size) }}</div>
        </div>
      </div>

    </div>

    <div v-if="mq" class="marquee" :style="{ left: mq.left + 'px', top: mq.top + 'px', width: mq.width + 'px', height: mq.height + 'px' }"></div>
    <div v-if="upBox" class="dlg-scrim" @click.self="upBox = false" @keydown.esc="upBox = false">
      <div class="dlg upbox" role="dialog" :aria-label="tr('Enviar para esta pasta')">
        <h2>{{ tr('Enviar para ') }}{{ folderName }}</h2>
        <button type="button" class="upzone" @click="boxPick(false)">
          <Icon name="upload" />
          <b>{{ tr('Solte aqui pastas e arquivos') }}</b>
          <span>{{ tr('ou clique para escolher arquivos') }}</span>
        </button>
        <button type="button" class="linkbtn" @click="boxPick(true)">{{ tr('Escolher uma pasta inteira') }}</button>
        <div class="dlg-act"><button class="btn" type="button" @click="upBox = false">{{ tr('Cancelar') }}</button></div>
      </div>
    </div>
    <PcPicker v-if="pcRoot" :root="pcRoot" :dest="folderName" :send-now="pcSend" @done="onPcDone" @close="pcRoot = null" />
    <div v-if="dragging" class="dropzone"><div><Icon name="upload" /><b>{{ tr('Solte para enviar para ') }}{{ folderName }}</b></div></div>
    <FolderStyle v-if="styleFor" :source="source" :path="styleFor.path" :name="styleFor.name" @close="styleFor = null" />
    <ItemMenu v-if="menu" :x="menu.x" :y="menu.y" :entries="menu.entries" @pick="menuPick" @close="menu = null" />
    <FileViewer v-if="openFile" :source="source" :item="openFile" :siblings="siblingsFiles" :can-modify="canModify" :can-download="canDownload"
      @close="closeViewer" @go="open" @saved="load(true)" @delete="doDelete([$event])" @share="shareItem(source, $event)" />
    <div v-else-if="isFile && !loading && !error" class="vazio">{{ tr('Arquivo não encontrado.') }}</div>
  </div>
</template>
