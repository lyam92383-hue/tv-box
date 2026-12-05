/* TV Box — catalogue des applications du lanceur.
 * Pour ajouter une app à la main : copie un bloc et change id / name / url / couleurs.
 * (Tu peux aussi en ajouter directement depuis le lanceur : bouton Options → « Ajouter une application ».) */
(function () {
  const yt = `<svg viewBox="0 0 120 84" class="lg-yt"><rect x="0" y="0" width="120" height="84" rx="24" fill="#ff0033"/><path d="M48 24 L84 42 L48 60 Z" fill="#fff"/></svg>`;
  const spotify = `<svg viewBox="0 0 100 100" class="lg-sp"><circle cx="50" cy="50" r="50" fill="#1ed760"/><path d="M24 36c18-6 38-5 54 4" stroke="#121212" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M27 52c15-5 31-4 44 3" stroke="#121212" stroke-width="6.5" fill="none" stroke-linecap="round"/><path d="M30 66c12-3 24-3 35 3" stroke="#121212" stroke-width="5" fill="none" stroke-linecap="round"/></svg>`;
  const twitch = `<svg viewBox="0 0 90 100" class="lg-tw"><path d="M12 0 L4 18 V86 H26 V100 H40 L54 86 H72 L90 68 V0 Z" fill="#fff"/><path d="M18 8 H82 V64 L68 78 H50 L36 92 V78 H18 Z" fill="#9146ff"/><rect x="40" y="24" width="8" height="26" fill="#fff"/><rect x="62" y="24" width="8" height="26" fill="#fff"/></svg>`;
  const primeSmile = `<svg viewBox="0 0 200 40" class="lg-pv-smile"><path d="M8 8 C60 38 140 38 186 10" stroke="#1399ff" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M168 4 L190 9 L180 28" stroke="#1399ff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  window.TV_APPS = [
    {
      id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/tv#/',
      tagline: 'L’interface YouTube pensée pour la télé. Tout se pilote à la croix.',
      bg: '#ffffff', accent: '#ff0033', hero: ['#2a0006', '#ff0033'],
      face: `<div class="face-yt">${yt}<span>YouTube</span></div>`
    },
    {
      id: 'netflix', name: 'Netflix', url: 'https://www.netflix.com/browse',
      tagline: 'Séries, films et documentaires. Reprends là où tu t’es arrêté.',
      bg: '#000000', accent: '#e50914', hero: ['#140000', '#b20710'],
      face: `<div class="face-nf">NETFLIX</div>`
    },
    {
      id: 'prime', name: 'Prime Video', url: 'https://www.primevideo.com',
      tagline: 'Films, séries Amazon Original et sport en direct.',
      bg: '#00050d', accent: '#1399ff', hero: ['#000a18', '#0f79af'],
      face: `<div class="face-pv"><span>prime video</span>${primeSmile}</div>`
    },
    {
      id: 'animesama', name: 'Anime-Sama', url: 'https://anime-sama.to/',
      tagline: 'Tes animes et scans, version grand écran.',
      bg: 'linear-gradient(135deg,#0b1026 0%,#1b2a6b 60%,#3b5bdb 100%)', accent: '#5c7cfa', hero: ['#070b1c', '#3b5bdb'],
      face: `<div class="face-as"><b>ANIME</b><i>SAMA</i></div>`
    },
    {
      id: 'popflix', name: 'PopFlix', url: 'https://popflix.fr/',
      tagline: 'Films et séries, à lancer depuis le canapé.',
      bg: 'linear-gradient(135deg,#1a0508 0%,#5c0f1e 55%,#ff3d5a 100%)', accent: '#ff3d5a', hero: ['#14040a', '#d72c4a'],
      face: `<div class="face-pf"><span class="pop">POP</span><span class="flix">FLIX</span></div>`
    },
    {
      id: 'disney', name: 'Disney+', url: 'https://www.disneyplus.com',
      tagline: 'Disney, Pixar, Marvel, Star Wars et National Geographic.',
      bg: 'radial-gradient(ellipse at 50% 120%,#1f6fd1 0%,#0a2a7a 45%,#040d2e 100%)', accent: '#2f80ed', hero: ['#030a26', '#1450b8'],
      face: `<div class="face-dp">Disney<sup>+</sup></div>`
    },
    {
      id: 'twitch', name: 'Twitch', url: 'https://www.twitch.tv',
      tagline: 'Les streams en direct de tes créateurs préférés.',
      bg: '#9146ff', accent: '#9146ff', hero: ['#14062e', '#7a3cf0'],
      face: `<div class="face-tw">${twitch}<span>twitch</span></div>`
    },
    {
      id: 'crunchyroll', name: 'Crunchyroll', url: 'https://www.crunchyroll.com',
      tagline: 'Simulcasts officiels, une heure après le Japon.',
      bg: '#f47521', accent: '#f47521', hero: ['#2a1003', '#f47521'],
      face: `<div class="face-cr">crunchyroll</div>`
    },
    {
      id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com',
      tagline: 'Ta musique et tes podcasts en fond pendant la soirée.',
      bg: '#121212', accent: '#1ed760', hero: ['#03140a', '#1db954'],
      face: `<div class="face-sp">${spotify}<span>Spotify</span></div>`
    }
  ];
})();
