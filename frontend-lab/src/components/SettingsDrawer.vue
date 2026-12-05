<script setup>
import { watch, ref, nextTick } from "vue";
import { useRouter } from "vue-router";
import Icon from "./Icon.vue";
import { app, ui, setUi, doLogout, isAdmin, startUsbPolling } from "@/store/app";
import { t, lang, setLang } from "@/lib/i18n";

const router = useRouter();
const closeBtn = ref(null);
const close = () => setUi({ settingsOpen: false });

watch(() => ui.settingsOpen, async (o) => { if (o) { await nextTick(); closeBtn.value?.focus(); } });

async function sair() {
  close();
  await doLogout(true);
  router.replace("/login");
}
function go(path) { close(); router.push(path); }
function freq(v) { setUi({ usbRefresh: v }); startUsbPolling(); }
</script>

<template>
  <div class="cfg-scrim" @click="close"></div>
  <aside class="cfg" :aria-label="t('Configurações')" role="dialog" aria-modal="true" @keydown.esc="close">
    <header>
      <b>{{ t('Configurações') }}</b>
      <button ref="closeBtn" class="ib" :aria-label="t('Fechar')" @click="close"><Icon name="x" /></button>
    </header>
    <div class="body">
      <div class="conta">
        <span class="ico"><Icon name="person" /></span>
        <div class="l"><b>{{ app.user?.username }}</b><span>{{ isAdmin() ? t('Administrador') : t('Usuário') }}</span></div>
        <button class="btn" type="button" style="min-height: 40px" @click="sair" :title="t('Sair')" :aria-label="t('Sair')"><Icon name="signout" /><span class="lbl">{{ t('Sair') }}</span></button>
      </div>

      <div class="sec">{{ t('Modo de cor') }}</div>
      <div class="temas">
        <button class="tema" :aria-pressed="ui.theme === 'auto'" @click="setUi({ theme: 'auto' })"><span class="sw2"><i style="background: #e6e9ed"></i><i style="background: #1f0c4c"></i></span>{{ t('Automático') }}</button>
        <button class="tema" :aria-pressed="ui.theme === 'light'" @click="setUi({ theme: 'light' })"><span class="sw2"><i style="background: #e6e9ed"></i><i style="background: #0b62b8"></i></span>{{ t('Claro') }}</button>
        <button class="tema" :aria-pressed="ui.theme === 'dark'" @click="setUi({ theme: 'dark' })"><span class="sw2"><i style="background: #1f0c4c"></i><i style="background: #01ced3"></i></span>{{ t('Escuro') }}</button>
      </div>
      <div class="meta" style="padding: 6px 0 8px">{{ t('Automático segue o claro ou escuro do aparelho. A escolha fica salva neste navegador.') }}</div>

      <div class="sec">Idioma · Language</div>
      <div class="opt">
        <div class="l"><b>{{ t('Idioma da interface') }}</b><span>{{ t('A tradução para inglês ainda está incompleta.') }}</span></div>
        <div class="seg">
          <button :aria-pressed="lang === 'pt'" @click="setLang('pt')">Português</button>
          <button :aria-pressed="lang === 'en'" @click="setLang('en')">English</button>
        </div>
      </div>

      <div class="sec">{{ t('Aparência') }}</div>
      <div class="opt">
        <div class="l"><b>{{ t('Densidade') }}</b><span>{{ t('Linhas mais baixas mostram mais arquivos.') }}</span></div>
        <div class="seg">
          <button :aria-pressed="ui.density === 'comfortable'" @click="setUi({ density: 'comfortable' })">{{ t('Confortável') }}</button>
          <button :aria-pressed="ui.density === 'compact'" @click="setUi({ density: 'compact' })">{{ t('Compacta') }}</button>
        </div>
      </div>
      <div class="opt">
        <div class="l"><b>{{ t('Menu lateral recolhido') }}</b><span>{{ t('Só ícones, para ganhar espaço.') }}</span></div>
        <button class="sw" role="switch" :aria-checked="ui.rail" :aria-label="t('Menu lateral recolhido')" @click="setUi({ rail: !ui.rail })"></button>
      </div>

      <template v-if="app.usb !== null">
        <div class="sec">{{ t('Pendrives') }}</div>
        <div class="opt">
          <div class="l"><b>{{ t('Atualizar a lista') }}</b><span>{{ t('De quanto em quanto tempo procurar pendrives.') }}</span></div>
          <div class="seg">
            <button :aria-pressed="ui.usbRefresh === 3" @click="freq(3)">3 s</button>
            <button :aria-pressed="ui.usbRefresh === 10" @click="freq(10)">10 s</button>
            <button :aria-pressed="ui.usbRefresh === 0" @click="freq(0)">{{ t('Manual') }}</button>
          </div>
        </div>
      </template>

      <div class="sec">{{ t('Mais') }}</div>
      <button class="linkcard" @click="go('/ajustes')"><b>{{ t('Minha conta') }}</b><small>{{ t('Senha, 2FA, chaves de API e compartilhamentos') }}</small></button>
      <button v-if="isAdmin()" class="linkcard" @click="go('/admin')"><b>{{ t('Administração') }}</b><small>{{ t('Usuários, sistema e atividade') }}</small></button>
    </div>
  </aside>
</template>
