# Ponte — YT Music para Spotify (PWA)

Web App instalável (**PWA**) feito para quem usa **YouTube Music** no Android e quer compartilhar músicas com amigos que usam **Spotify**.

Graças à **Web Share Target API**, depois de instalado pelo Chrome no Android o **Ponte** aparece direto no menu **Compartilhar** do YouTube Music.

## O que funciona sem precisar de conta nem chave de API
- Recebe links direto do botão **Compartilhar** do YouTube Music (ou colados manualmente).
- Aceita links `music.youtube.com`, `youtube.com`, `m.youtube.com`, `youtu.be` e textos misturados (como `"Música - Artista https://..."`).
- Lê título e canal via **oEmbed do YouTube** (com fallback via `noembed.com`).
- Limpa automaticamente tags como `(Official Video)`, `(Audio)`, `(Clipe Oficial)`, `ft.`, `- Topic`, `VEVO`.
- Confirma a faixa oficial, álbum, ano e capa em alta resolução via catálogo público (iTunes Search API) e permite **ajustar manualmente** ou escolher **outras versões**.
- Gera dois tipos de link prontos para enviar:
  - **Faixa (`song.link/y/<id>`):** abre a página universal onde seu amigo toca em **Spotify** e vai direto para a faixa exata.
  - **Busca Spotify (`open.spotify.com/search/...`):** abre direto no aplicativo do Spotify já com a música pesquisada.
- Botão nativo **Compartilhar** (abre WhatsApp, Telegram etc. no Android), botão **Copiar** e histórico local de músicas recentes.

## Como publicar de graça (HTTPS obrigatório para PWA)
Para que o Chrome do Android permita instalar o app e integrá-lo ao menu **Compartilhar**, ele precisa estar em um endereço **HTTPS**.

### Opção mais rápida: Vercel ou Netlify
1. Suba a pasta `ponte-musica` para um repositório no GitHub (ou arraste a pasta em [app.netlify.com/drop](https://app.netlify.com/drop)).
2. Na Vercel, importe o repositório sem nenhuma configuração de build (é 100% estático).
3. Abra o endereço `https://seu-app.vercel.app` no **Chrome** do Android.

### Como instalar no Android
1. Abra o link publicado no **Google Chrome**.
2. Toque no menu **⋮** → **Instalar aplicativo** (ou use o botão **Instalar** dentro do app).
3. No **YouTube Music**, toque em **Compartilhar** em qualquer música → escolha **Ponte**.
4. O link já aparece convertido — toque em **Compartilhar** para mandar no WhatsApp.

## Opcional: link EXATO `open.spotify.com/track/...`
O projeto já inclui a função serverless `api/spotify.js` para retornar o link direto da faixa no Spotify (sem passar por página intermediária).

1. Crie um app no [Spotify for Developers](https://developer.spotify.com/dashboard) *(exige conta Spotify Premium desde fev/2026)*.
2. Na Vercel, adicione as variáveis de ambiente:
   - `SPOTIFY_CLIENT_ID`
   - `SPOTIFY_CLIENT_SECRET`
3. Em `config.json`, troque `"spotifyApi": false` para `"spotifyApi": true`.
4. Faça um novo deploy. O modo **Spotify direto** aparecerá automaticamente no app.

## Estrutura dos arquivos
```
ponte-musica/
├── index.html            # Interface principal (PWA)
├── styles.css            # Design system responsivo (Vanilla CSS)
├── app.js                # Extração, limpeza, matching e Web Share
├── config.json           # Ativa/desativa o endpoint opcional do Spotify
├── manifest.webmanifest  # Manifesto PWA + Web Share Target (Android)
├── sw.js                 # Service Worker (instalação e cache do shell)
├── icons/                # Ícones PNG (192, 512, maskable, apple-touch)
├── api/spotify.js        # Função serverless opcional para Vercel
└── vercel.json           # Headers de manifest e service worker
```
