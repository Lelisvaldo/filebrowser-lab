<script setup>
import { t as tr } from "@/lib/i18n";
import Icon from "./Icon.vue";
import { visible, pause, resume, cancel, dismiss, eta } from "@/store/transfers";
import { bytes, speed, duration } from "@/lib/format";

defineProps({ compact: { type: Boolean, default: false } });
const mv = (t) => t.kind === "move" || t.kind === "copy";
// mover/copiar: com bytes conhecidos mostra a porcentagem real; sem eles (começando, ou renomear na mesma partição) a barra anima inteira
const real = (t) => mv(t) && t.status === "running" && t.size > 0;
const pc = (t) => mv(t) ? (t.status === "done" ? 100 : real(t) ? Math.min(99, Math.floor((t.loaded / t.size) * 100)) : t.status === "running" ? 100 : 0) : (t.size > 0 ? Math.min(100, Math.floor((t.loaded / t.size) * 100)) : t.status === "done" ? 100 : 0);
const text = (t) => {
  if (t.status === "done") return tr("Concluído");
  if (mv(t) && t.status === "running" && !real(t)) return t.kind === "move" ? tr("Movendo…") : tr("Copiando…");
  if (t.status === "error") return t.error || tr("Falhou");
  if (t.status === "queued") return tr("Na fila");
  if (t.status === "paused") return pc(t) + "%" + tr(" · pausado");
  const e = eta(t);
  return pc(t) + "%" + (t.speed ? " · " + speed(t.speed) : "") + (isFinite(e) ? tr(" · faltam ") + duration(e) : "");
};
</script>

<template>
  <div class="tlist" :class="{ compact }">
    <template v-for="t in visible()" :key="t.id">
      <div v-if="compact" class="tc2" :class="{ ok: t.status === 'done' }" :title="mv(t) ? t.label : t.source + t.path">
        <div class="tn">{{ mv(t) ? (t.kind === "move" ? tr('Mover: ') : tr('Copiar: ')) : "" }}{{ t.name }}</div>
        <div v-if="mv(t) && t.fromDir" class="meta tft">{{ t.fromDir }} → {{ t.dir }}<template v-if="real(t) && t.items > 1"> · {{ tr('item') }} {{ t.item }} {{ tr('de') }} {{ t.items }}<template v-if="t.curName">: {{ t.curName }}</template></template></div>
        <div class="tr2">
          <div class="bar" :class="{ anim: t.status === 'running' && !real(t), cheio: t.status === 'error' }"><i :style="{ width: pc(t) + '%' }"></i></div>
          <span class="meta" :class="{ fx: real(t) && t.status === 'running' }">{{ text(t) }}</span>
          <div class="acts">
            <button v-if="t.status === 'running' && !mv(t)" class="ib" :aria-label="tr('Pausar ') + t.name" :title="tr('Pausar')" @click="pause(t)"><Icon name="pause" /></button>
            <button v-else-if="t.status === 'paused'" class="ib" :aria-label="tr('Retomar ') + t.name" :title="tr('Retomar')" @click="resume(t)"><Icon name="play" /></button>
            <button v-if="['running', 'paused', 'queued'].includes(t.status) && !mv(t)" class="ib" :aria-label="tr('Cancelar ') + t.name" :title="tr('Cancelar')" @click="cancel(t)"><Icon name="dismiss" /></button>
            <button v-else-if="t.status !== 'running'" class="ib" :aria-label="tr('Dispensar')" :title="tr('Dispensar')" @click="dismiss(t)"><Icon name="dismiss" /></button>
          </div>
        </div>
      </div>
      <div v-else class="tr" :class="{ ok: t.status === 'done' }">
        <div class="ico"><Icon :name="mv(t) ? 'transfer' : 'upload'" /></div>
        <div style="min-width: 0">
          <div class="nm">{{ t.name }}</div>
          <div class="meta">{{ mv(t) ? (t.fromDir ? t.fromDir + " → " + t.dir : t.label) : t.source + t.dir + " · " + bytes(t.size) }}</div>
        </div>
        <div class="acts">
          <button v-if="t.status === 'running' && !mv(t)" class="ib" :aria-label="tr('Pausar ') + t.name" :title="tr('Pausar')" @click="pause(t)"><Icon name="pause" /></button>
          <button v-else-if="t.status === 'paused'" class="ib" :aria-label="tr('Retomar ') + t.name" :title="tr('Retomar')" @click="resume(t)"><Icon name="play" /></button>
          <button v-if="['running', 'paused', 'queued'].includes(t.status) && !mv(t)" class="ib" :aria-label="tr('Cancelar ') + t.name" :title="tr('Cancelar')" @click="cancel(t)"><Icon name="dismiss" /></button>
          <button v-else-if="t.status !== 'running'" class="ib" :aria-label="tr('Dispensar')" :title="tr('Dispensar')" @click="dismiss(t)"><Icon name="dismiss" /></button>
        </div>
        <div class="bar" :class="{ anim: t.status === 'running' && !real(t), cheio: t.status === 'error' }"><i :style="{ width: pc(t) + '%' }"></i></div>
        <div class="meta">{{ text(t) }}</div>
      </div>
    </template>
    <div v-if="!visible().length" class="tvazio vi"><Icon name="transfer" /><span>{{ tr('Nenhuma transferência em andamento.') }}</span></div>
  </div>
</template>
