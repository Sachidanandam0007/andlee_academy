
(function(){
  'use strict';

  var PHOTO_BANK = {};
  var CONTENT = (window.ANNDLEE_CONTENT && typeof window.ANNDLEE_CONTENT === 'object') ? window.ANNDLEE_CONTENT : {};
  var SETTINGS = CONTENT.settings || {};
  var WA_PHONE = String(SETTINGS.whatsapp || '919500208272').replace(/\D/g, '');
  var REVIEWS_DEFAULT_URL = 'https://www.google.com/maps/search/?api=1&query=Anndlee+Block+Belt+Academy+NGGO+Colony+Coimbatore';

  var esc = function(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  };

  function safeUrl(u, allowBlob){
    if (!u || typeof u !== 'string') return '';
    var t = u.trim();
    if (/^(javascript|vbscript):/i.test(t)) return '';
    if (/^data:text\/html/i.test(t)) return '';
    if (PHOTO_BANK && PHOTO_BANK[t]) return PHOTO_BANK[t];
    if (allowBlob && /^blob:/i.test(t)) return t;
    if (/^#[a-z0-9-]+$/i.test(t)) return t;
    if (/^(https?:|mailto:|tel:|assets\/|data:image\/|data:video\/)/i.test(t)) return t;
    return '';
  }

  function rawPathUrl(u, allowBlob){
    if (!u || typeof u !== 'string') return '';
    var t = u.trim();
    if (/^(javascript|vbscript):/i.test(t)) return '';
    if (/^data:text\/html/i.test(t)) return '';
    if (allowBlob && /^blob:/i.test(t)) return t;
    if (/^(https?:|assets\/|data:image\/|data:video\/)/i.test(t)) return t;
    return '';
  }

  function firstBankPhoto(){
    if (PHOTO_BANK && PHOTO_BANK['assets/photos/anndlee-iska-championship-team.webp']) {
      return PHOTO_BANK['assets/photos/anndlee-iska-championship-team.webp'];
    }
    var ks = PHOTO_BANK ? Object.keys(PHOTO_BANK) : [];
    return ks.length ? PHOTO_BANK[ks[0]] : 'assets/photos/hero-belt-grading.webp';
  }

  function sanitizePlainObj(o){
    if (o === null || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(sanitizePlainObj);
    var out = {};
    Object.keys(o).forEach(function(k){
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      out[k] = sanitizePlainObj(o[k]);
    });
    return out;
  }

  /* ---------------- IndexedDB MediaVault + Automatic Garbage Collection ---------------- */
  var DB_NAME = 'anndlee_media_vault_v4';
  var DB_STORE = 'media';
  var objectUrlCache = new Map();

  function openVault(){
    return new Promise(function(resolve, reject){
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function(ev){
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function(){ resolve(req.result); };
      req.onerror = function(){ reject(req.error || new Error('Vault error')); };
    });
  }

  function vaultPut(key, blob, meta){
    return openVault().then(function(db){
      return new Promise(function(resolve, reject){
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put({
          blob: blob, size: blob.size || 0, type: blob.type || '', name: (meta && meta.name) || key, ts: Date.now()
        }, key);
        tx.oncomplete = function(){ resolve(true); };
        tx.onerror = function(){ reject(tx.error || new Error('Vault write failed')); };
      });
    });
  }

  function vaultGetRecord(key){
    if (!key) return Promise.resolve(null);
    return openVault().then(function(db){
      return new Promise(function(resolve){
        var tx = db.transaction(DB_STORE, 'readonly');
        var req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = function(){ resolve(req.result || null); };
        req.onerror = function(){ resolve(null); };
      });
    }).catch(function(){ return null; });
  }

  function vaultGetUrl(key){
    if (!key) return Promise.resolve(null);
    if (objectUrlCache.has(key)) return Promise.resolve(objectUrlCache.get(key));
    return vaultGetRecord(key).then(function(rec){
      if (rec && rec.blob) {
        var entry = { url: URL.createObjectURL(rec.blob), size: rec.size || rec.blob.size || 0 };
        objectUrlCache.set(key, entry);
        return entry;
      }
      return null;
    });
  }

  function vaultDelete(key){
    if (!key) return Promise.resolve(false);
    if (objectUrlCache.has(key)) {
      var prev = objectUrlCache.get(key);
      try { if (prev && prev.url) URL.revokeObjectURL(prev.url); } catch(e){}
      objectUrlCache.delete(key);
    }
    return openVault().then(function(db){
      return new Promise(function(resolve){
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(key);
        tx.oncomplete = function(){ resolve(true); };
        tx.onerror = function(){ resolve(false); };
      });
    }).catch(function(){ return false; });
  }

  function vaultListAllKeys(){
    return openVault().then(function(db){
      return new Promise(function(resolve){
        var tx = db.transaction(DB_STORE, 'readonly');
        var req = tx.objectStore(DB_STORE).getAllKeys();
        req.onsuccess = function(){ resolve(req.result || []); };
        req.onerror = function(){ resolve([]); };
      });
    }).catch(function(){ return []; });
  }

  function vaultStats(){
    return openVault().then(function(db){
      return new Promise(function(resolve){
        var tx = db.transaction(DB_STORE, 'readonly');
        var req = tx.objectStore(DB_STORE).getAll();
        req.onsuccess = function(){
          var list = req.result || [];
          var bytes = list.reduce(function(acc, r){ return acc + (r && r.size ? r.size : 0); }, 0);
          resolve({ count: list.length, bytes: bytes });
        };
        req.onerror = function(){ resolve({ count: 0, bytes: 0 }); };
      });
    }).catch(function(){ return { count: 0, bytes: 0 }; });
  }

  /* Collect EVERY currently active IndexedDB vaultKey across ALL sections */
  function collectActiveVaultKeys(st){
    var s = st || state;
    var active = new Set();
    if (s.logos) {
      if (s.logos.mainVaultKey) active.add(s.logos.mainVaultKey);
      if (s.logos.kbVaultKey) active.add(s.logos.kbVaultKey);
    }
    if (s.personalPhoto && s.personalPhoto.vaultKey) active.add(s.personalPhoto.vaultKey);
    if (s.hero && Array.isArray(s.hero.cards)) s.hero.cards.forEach(function(c){ if (c && c.vaultKey) active.add(c.vaultKey); });
    ['reels', 'cards', 'programmes', 'wdt7', 'team', 'gallery'].forEach(function(sec){
      if (Array.isArray(s[sec])) s[sec].forEach(function(item){ if (item && item.vaultKey) active.add(item.vaultKey); });
    });
    return active;
  }

  /* Collect EVERY relative assets/ repo path across ALL photos & videos sections */
  function collectActiveRepoMedia(st){
    var s = st || state;
    var paths = new Set();
    var addIfRel = function(u){
      if (u && typeof u === 'string' && /^assets\/(?:photos|videos)\/[A-Za-z0-9._-]+$/.test(u.trim())) {
        paths.add(u.trim());
      }
    };
    if (s.logos) { addIfRel(s.logos.main); addIfRel(s.logos.kb); }
    if (s.personalPhoto) addIfRel(s.personalPhoto.img);
    if (s.hero && Array.isArray(s.hero.cards)) s.hero.cards.forEach(function(c){ addIfRel(c && c.img); });
    ['reels', 'cards', 'programmes', 'wdt7', 'gallery'].forEach(function(sec){
      if (Array.isArray(s[sec])) s[sec].forEach(function(item){
        if (item) { addIfRel(item.img); addIfRel(item.src); }
      });
    });
    if (Array.isArray(s.team)) s.team.forEach(function(m){ addIfRel(m && m.avatar); });
    return Array.from(paths).sort();
  }

  /* Auto-remove orphaned old photos & videos from IndexedDB whenever CMS changes */
  function gcVault(){
    var active = collectActiveVaultKeys(state);
    return vaultListAllKeys().then(function(keys){
      var orphans = (keys || []).filter(function(k){ return !active.has(k); });
      return Promise.all(orphans.map(vaultDelete)).then(function(){ return orphans.length; });
    }).catch(function(){ return 0; });
  }

  /* ---------------- 1. Modal lock + Escape key ---------------- */
  function syncModalLock(){
    var open = !!document.querySelector('#vhd-modal.open, #gal-lb.open, #book-modal.open');
    document.body.classList.toggle('modal-open', open);
  }
  window.addEventListener('keydown', function(ev){
    if (ev.key === 'Escape') { closeVideoLightbox(); closePhotoLightbox(); closeBookingModal(); }
  });

  /* Hidden owner entrance (no visible link). Desktop: Ctrl + Alt + O + P. Phone/tablet: hold the footer logo for 3 seconds.
     /admin is protected by Google sign-in (allowed Gmail only) and the owner password, so finding it gives nothing away. */
  var ownerKeys = {};
  window.addEventListener('keydown', function(ev){
    var c = String(ev.code || '').toLowerCase();
    if (c === 'keyo' || c === 'keyp') ownerKeys[c] = true;
    if (ev.ctrlKey && ev.altKey && ownerKeys.keyo && ownerKeys.keyp) { ownerKeys = {}; ev.preventDefault(); window.location.href = '/admin/'; }
  });
  window.addEventListener('keyup', function(ev){ delete ownerKeys[String(ev.code || '').toLowerCase()]; });
  window.addEventListener('blur', function(){ ownerKeys = {}; });
  (function(){
    var logo = document.querySelector('#footer img[data-cms-main-logo]'); if (!logo) return;
    var t = null;
    var start = function(){ clearTimeout(t); t = setTimeout(function(){ window.location.href = '/admin/'; }, 3000); };
    var stop = function(){ clearTimeout(t); };
    logo.addEventListener('pointerdown', start);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function(e){ logo.addEventListener(e, stop); });
    // iPhone/Android show a "save image" menu on long press; block it on this logo so the hold can finish
    logo.addEventListener('contextmenu', function(e){ e.preventDefault(); });
    logo.style.webkitTouchCallout = 'none';
    logo.style.webkitUserSelect = 'none';
    logo.style.userSelect = 'none';
    logo.style.touchAction = 'none';
    logo.setAttribute('draggable', 'false');
  })();

  /* ---------------- 2. Cloth Engine Hook ---------------- */
  window.__anndleeMountAllCloth = function(){
    if (!window.__anndleeCloth) return;
    document.querySelectorAll('#hero-trio .hero-float-fr').forEach(function(fr, idx){
      var im = fr.querySelector('img');
      if (im && (im.currentSrc || im.src)) {
        window.__anndleeCloth.mountPhoto(fr, im.currentSrc || im.src, {
          wind: 2.2, speed: 0.46 + idx * 0.04, amplitude: 9, drape: 9, cornerRadius: 18
        });
      }
    });
    document.querySelectorAll('.reel-fr').forEach(function(fr){
      var vid = fr.querySelector('video');
      if (vid) window.__anndleeCloth.mountVideo(fr, vid, {});
    });
  };

  /* ---------------- 3. Static Content Definitions & All-Media DEFAULTS ---------------- */
  var ACHIEVEMENT_COUNTERS = (Array.isArray(CONTENT.achievements) && CONTENT.achievements.length) ? CONTENT.achievements : [
    { val: 'World Taekwondo', txt: 'World Taekwondo Champions developed through Anndlee Block Belt Academy.' },
    { val: '3 International Bronze', txt: 'Three international bronze medalists at the World Hanmadang Taekwondo Championships, South Korea.' },
    { val: '20+', txt: 'International Kickboxing Medalists representing Coimbatore & India abroad.' },
    { val: '60+', txt: 'National Kickboxing Medalists across sub-junior, junior & senior categories.' },
    { val: '50+', txt: 'National Taekwondo Medalists achieving podium finishes across India.' },
    { val: '2 Medalists', txt: 'Two International Silambam Medalists showcasing traditional Tamil martial arts.' },
    { val: '8,000+', txt: 'Students trained under Master Anndlee across academies, schools and camps.' },
    { val: '10+ Black Belts', txt: '10+ Black Belt students forged and four coaches guiding daily training.' }
  ];

  var JOURNEY_LEVELS = (Array.isArray(CONTENT.levels) && CONTENT.levels.length) ? CONTENT.levels : [
    { lvl: 'LEVEL 01 – BEGINNER', desc: 'Introduction to basic discipline, conditioning, warm-up routines and foundational stances without pressure.' },
    { lvl: 'LEVEL 02 – FOUNDATION', desc: 'Mastery of clean punches, blocks, balanced kicking mechanics, coordination and core flexibility.' },
    { lvl: 'LEVEL 03 – INTERMEDIATE', desc: 'Multi-strike combinations, pad-work rhythm, structured belt grading tests and guided partner drills.' },
    { lvl: 'LEVEL 04 – ADVANCED', desc: 'Tactical sparring fluency, weapon/staff skills, high-output stamina and referee competition rules.' },
    { lvl: 'LEVEL 05 – BLACK BELT / CHAMPIONSHIP', desc: 'Leadership coaching under Master Anndlee, national/international tournament preparation and black belt excellence.' }
  ];

  var BRANCHES_DATA = (Array.isArray(CONTENT.branches) && CONTENT.branches.length) ? CONTENT.branches : [
    {
      id: 'nggo', badge: 'Ashokapuram (NGGO Colony) · Main Headquarters', name: 'Ashokapuram (NGGO Colony) Branch',
      address: 'Anndlee Kick boxing Academy — Located at IV/320, Main Road, NGGO Colony, Ashokapuram, Thudiyalur, Coimbatore, Tamil Nadu – 641022',
      phone: '+91 95002 08272',
      progs: 'Kickboxing, Taekwondo, Kung Fu, Boxing, Gymnastics & SILAMBAM - தமிழ் சிலம்பம்',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Anndlee+Kick+boxing+Academy+IV%2F320+Main+Road+NGGO+Colony+Ashokapuram+Coimbatore+641022',
      embedUrl: 'https://maps.google.com/maps?q=Anndlee%20Kick%20boxing%20Academy%20IV%2F320%20Main%20Road%20NGGO%20Colony%20Ashokapuram%20Coimbatore%20641022&output=embed',
      selectVal: 'Ashokapuram (NGGO Colony) — Main HQ (641022)'
    },
    {
      id: 'nsn', badge: 'Narasimhanaickenpalayam Branch', name: 'Narasimhanaickenpalayam Branch',
      address: 'Anndlee Block Belt Academy — Located in Samy Complex on Mettupalayam Main Road (above State Bank of India), Narasimhanaickenpalayam, Coimbatore, Tamil Nadu – 641031',
      phone: '+91 95002 08272',
      progs: 'Kickboxing, Taekwondo, Kung Fu, Boxing, Gymnastics & Silambam',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Anndlee+Block+Belt+Academy+Samy+Complex+Mettupalayam+Main+Road+State+Bank+of+India+Narasimhanaickenpalayam+Coimbatore+641031',
      embedUrl: 'https://maps.google.com/maps?q=Anndlee%20Block%20Belt%20Academy%20Samy%20Complex%20Mettupalayam%20Main%20Road%20Narasimhanaickenpalayam%20Coimbatore%20641031&output=embed',
      selectVal: 'Narasimhanaickenpalayam — Samy Complex (641031)'
    },
    {
      id: 'kavundam', badge: 'Kavundampalayam Branch', name: 'Kavundampalayam Branch',
      address: 'AnndLee Kick boxing Academy — Located on the 2nd Floor, 5/11, Union Road (near City Bakery), Kavundampalayam, Coimbatore, Tamil Nadu – 641030',
      phone: '+91 95002 08272',
      progs: 'Kickboxing, Boxing, Taekwondo, Kung Fu, Gymnastics & Practical Self-Defence',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=AnndLee+Kick+boxing+Academy+2nd+Floor+5%2F11+Union+Road+City+Bakery+Kavundampalayam+Coimbatore+641030',
      embedUrl: 'https://maps.google.com/maps?q=AnndLee%20Kick%20boxing%20Academy%20Union%20Road%20Kavundampalayam%20Coimbatore%20641030&output=embed',
      selectVal: 'Kavundampalayam — Union Road (641030)'
    },
    {
      id: 'sathy', badge: 'Partnered with Green Turf Academy', name: 'Sathyamangalam Branch',
      address: 'Anndlee Block Belt Academy — Tippu Sultan Road, Opposite PK Mobiles, Northpet (Partnered with Green Turf Academy), Sathyamangalam, Tamil Nadu – 638401',
      phone: '+91 95002 08272',
      progs: 'Multi-Discipline Martial Arts, Kickboxing, Taekwondo & Youth Conditioning',
      mapUrl: 'https://www.google.com/maps/search/?api=1&query=Anndlee+Academy+Green+Turf+Academy+Tippu+Sultan+Road+Sathyamangalam+638401',
      embedUrl: 'https://maps.google.com/maps?q=Green%20Turf%20Academy%20Tippu%20Sultan%20Road%20Sathyamangalam%20638401&output=embed',
      selectVal: 'Sathyamangalam (Partnered with Green Turf Academy — 638401)'
    }
  ];

  var GALLERY_CATEGORIES = ['All', 'Championships', 'International Competitions', 'State & National Competitions', 'Belt Grading', 'Training', 'Academy Events'];

  var DEFAULTS = {
    updatedAt: 0,
    logos: {
      main: 'assets/photos/anndlee-block-belt-logo.png',
      kb: 'assets/photos/anndlee-kickboxing-logo-new.png',
      mainVaultKey: '',
      kbVaultKey: ''
    },
    personalPhoto: {
      img: 'assets/photos/hero-kid-kick.webp',
      vaultKey: ''
    },
    hero: {
      wingBadge: 'AnndLee Kick-Boxing Wing · Affiliated Under Master Anndlee',
      headline: 'TRAIN HARD. FIGHT SMART. TRANSFORM LIVES.',
      sub: 'Six martial arts and sports disciplines. One academy. One training community.',
      ageLine: 'Training for ages 4+ — children, teenagers, adults and seniors, including boys, girls, women and men.',
      ctaText: 'BOOK YOUR FREE TRIAL →',
      ratingValue: '4.8', reviewCount: '190+', reviewsUrl: REVIEWS_DEFAULT_URL,
      cards: [
        { img: 'assets/photos/hero-kid-kick.webp', vaultKey: '', title: 'AGES 4+ COACHING', tag: 'DISCIPLINE' },
        { img: 'assets/photos/master-anndlee.webp', vaultKey: '', title: 'MASTER ANNDLEE', tag: 'HEAD COACH' },
        { img: 'assets/photos/hero-belt-grading.webp', vaultKey: '', title: 'CHAMPIONSHIP TEAM', tag: 'COIMBATORE' }
      ]
    },
    programmes: [
      {
        id: 'kickboxing', num: '01', title: 'KICKBOXING', subtitle: 'Striking · Ring Conditioning',
        tamil: '', img: 'assets/photos/anndlee-iska-championship-team.webp', vaultKey: '', isKB: true,
        intro: 'A dynamic combat sport combining crisp punches, powerful kicks, fitness and practical fighting skills.',
        training: 'Focus mitts, heavy bag intervals, defensive slips/blocks, kick-punch combinations and supervised sparring.',
        benefits: 'Explosive cardio fitness, weight management, sharpened reflexes, confidence and ring readiness.',
        events: 'CDAKA, ISKA India & ISKA TN district, state, national and international championships.'
      },
      {
        id: 'taekwondo', num: '02', title: 'TAEKWONDO', subtitle: 'Dynamic Kicks · Discipline',
        tamil: '', img: 'assets/photos/anndlee-taekwondo-championship.webp', vaultKey: '', isKB: false,
        intro: 'A Korean martial art focused on dynamic high kicks, technical skills, discipline and respectful focus.',
        training: 'Paddle and target kicking, poomsae forms, kyorgi sparring footwork, agility ladders and Hanmadang skills.',
        benefits: 'Flexibility, posture balance, mental focus, structured belt progression and sports certificates.',
        events: 'Tamil Nadu Taekwondo Association (TNTA), state, national & World Hanmadang Championships.'
      },
      {
        id: 'kungfu', num: '03', title: 'KUNG FU', subtitle: 'Traditional Forms · Self-Defence',
        tamil: '', img: 'assets/photos/master-anndlee.webp', vaultKey: '', isKB: false,
        intro: 'A traditional Chinese martial art uniting rooted power, techniques, classical forms and self-defence.',
        training: 'Foundational forms, hand-eye trapping drills, low-stance conditioning and practical defence scenarios.',
        benefits: 'Core stability, calm awareness, full-body coordination and lifelong discipline for ages 4+.',
        events: 'Invitational traditional martial arts demonstrations, forms competitions and belt gradings.'
      },
      {
        id: 'boxing', num: '04', title: 'BOXING', subtitle: 'Footwork · Guard & Power',
        tamil: '', img: 'assets/photos/anndlee-team-india-gate.webp', vaultKey: '', isKB: false,
        intro: 'Develop clean punching techniques, defensive head movement, sharp footwork and athletic fitness.',
        training: 'Shadowboxing, double-end & heavy bag rounds, defensive parries and supervised technical ring craft.',
        benefits: 'Upper-body stamina, timing, composure under pressure and elite aerobic endurance.',
        events: 'District, state and national amateur boxing & combat sports tournaments.'
      },
      {
        id: 'gymnastics', num: '05', title: 'GYMNASTICS', subtitle: 'Control · Flexibility · Balance',
        tamil: '', img: 'assets/photos/hero-kid-kick.webp', vaultKey: '', isKB: false,
        intro: 'Build physical control through movement, flexibility, strength and balance — including coaching tailored for dancers & athletes.',
        training: 'Splits, backbends, handstands, cartwheels, round-offs and crash-mat tumbling progressions.',
        benefits: 'Injury prevention, effortless agility, dance & sports performance boost and body awareness from age 4+.',
        events: 'Inter-academy gymnastic showcases and multi-sport agility assessments.'
      },
      {
        id: 'silambam', num: '06', title: 'SILAMBAM - தமிழ் சிலம்பம்', subtitle: 'Tamil Staff Art',
        tamil: 'தமிழ் மண்ணின் போர்க்கலை; அனைவருக்குமான தற்காப்புக் கலை.', img: 'assets/photos/hero-belt-grading.webp', vaultKey: '', isKB: false,
        intro: 'A traditional Tamil martial art based on flowing bamboo staff techniques, coordinated footwork and weapon defence.',
        training: 'Kambu (bamboo staff) rotations, defensive blocks, footwork patterns and paired staff exchanges.',
        benefits: 'Wrist speed, ambidextrous coordination, cultural pride and full-arm conditioning.',
        events: 'National & International Silambam Championships, CODISTA and cultural showcases.'
      }
    ],
    team: [
      {
        name: 'MASTER ANNDLEE ANAND KUMAR', role: 'Founder | General Secretary | Head Coach | 3RD DAN BLACK BELT',
        isMaster: true, avatar: 'assets/photos/master-anndlee.webp', vaultKey: '',
        creds: [
          'World Taekwondo Champion; International Kung Fu Medalist; National Kickboxing Medalist.',
          'Over 15 years’ coaching & martial arts experience across Tamil Nadu.',
          'Trained 8,000+ students under Coimbatore’s unified six-discipline academy system.'
        ]
      },
      {
        name: 'ABISHEK B.', role: 'Senior Coach | 1ST DAN BLACK BELT', isMaster: false, avatar: 'assets/photos/black-belts-dan.webp', vaultKey: '',
        creds: [
          'Three-time WAKO India National Kickboxing Champion.',
          'ISKA International Kickboxing Bronze Medalist; two-time WAKO India International Kickboxing Silver Medalist.',
          'Certified international kickboxing coaching-camp participant (three times).'
        ]
      },
      {
        name: 'SINGATAMIZHAN', role: 'Coach | 1ST DAN BLACK BELT', isMaster: false, avatar: 'assets/photos/gallery-taekwondo-dan1.webp', vaultKey: '',
        creds: [
          'Two-time WAKO Kickboxing National Champion; ISKA Kickboxing National Champion.',
          'Completed two international kickboxing coaching camps.'
        ]
      },
      {
        name: 'DIVIN V.', role: 'Coach | 1ST DAN Black Belts in Kung Fu, Taekwondo & Karate', isMaster: false, avatar: 'assets/photos/anndlee-taekwondo-championship.webp', vaultKey: '',
        creds: [
          'Two-time WAKO India National Champion; ISKA India National Kickboxing Champion.',
          '1ST DAN Black Belts in Kung Fu, Taekwondo and Karate.',
          'International coaching-camp certifications.'
        ]
      },
      {
        name: 'LAKSHAN M', role: 'Coach | International Kickboxing Medalist & 2x National Champion', isMaster: false, avatar: 'assets/photos/anndlee-iska-championship-team.webp', vaultKey: '',
        creds: [
          'International Kickboxing Medalist.',
          'Three-time State / National Gold Medalist; two-time National Champion.',
          'Certified participant in a National Kickboxing Coaching Camp.'
        ]
      }
    ],
    reels: [
      { id: 'r1', title: 'Kickboxing Ring & Pad Conditioning', sub: 'NSN Palayam & NGGO Colony HQ', tag: 'COIMBATORE · RING', src: 'assets/videos/reel-01-nsn-palayam-kickboxing.mp4', vaultKey: '' },
      { id: 'r2', title: 'ISKA & Championship Victory Squad', sub: 'Kickboxing · Team India', tag: 'ISKA · PODIUM', src: 'assets/videos/reel-02-iska-2026.mp4', vaultKey: '' },
      { id: 'r3', title: 'World Hanmadang Championship Journey', sub: 'Taekwondo Excellence · Podium Form', tag: 'WORLD STAGE', src: 'assets/videos/reel-03-world-hanmadang.mp4', vaultKey: '' },
      { id: 'r4', title: 'Korea Martial Arts & Global Exposure', sub: 'International Taekwondo Experience', tag: 'INTERNATIONAL', src: 'assets/videos/reel-04-korea-welcome.mp4', vaultKey: '' },
      { id: 'r5', title: 'Six Sports · Ages 4+ Academy', sub: 'Coimbatore Black Belt Community', tag: 'UNIFIED ACADEMY', src: 'assets/videos/reel-05-academy-promo.mp4', vaultKey: '' }
    ],
    cards: [
      { title: 'Championships', sub: 'World, National & State Podiums', img: 'assets/photos/anndlee-iska-championship-team.webp', vaultKey: '' },
      { title: 'Kickboxing Wing', sub: 'Ring IQ · Heavy Bags · Pads', img: 'assets/photos/anndlee-team-india-gate.webp', vaultKey: '' },
      { title: 'Ages 4+ Foundations', sub: 'Confidence, Focus & Flexibility', img: 'assets/photos/hero-kid-kick.webp', vaultKey: '' },
      { title: 'Belt Grading Ceremonies', sub: 'Recognised Quarterly Milestones', img: 'assets/photos/hero-belt-grading.webp', vaultKey: '' },
      { title: 'Gymnastics & Agilities', sub: 'Flow for Dancers & Athletes', img: 'assets/photos/anndlee-taekwondo-championship.webp', vaultKey: '' }
    ],
    wdt7: [
      { icon: '01', label: '01 · LEADERSHIP', heading: 'EXPERIENCED LEADERSHIP', desc: '15+ years of World Champion mentorship under Master Anndlee Anand Kumar (3rd Dan Black Belt).', img: 'assets/photos/master-anndlee.webp', vaultKey: '' },
      { icon: '02', label: '02 · SIX ARTS', heading: 'SIX DISCIPLINES', desc: 'Kickboxing, Taekwondo, Kung Fu, Boxing, Gymnastics & SILAMBAM under one unified fee.', img: 'assets/photos/anndlee-iska-championship-team.webp', vaultKey: '' },
      { icon: '03', label: '03 · SYLLABUS', heading: 'STRUCTURED TRAINING', desc: 'Progressive 5-level syllabus from complete beginners at age 4+ to black belt readiness.', img: 'assets/photos/hero-belt-grading.webp', vaultKey: '' },
      { icon: '04', label: '04 · PODIUMS', heading: 'CHAMPIONSHIP EXPOSURE', desc: 'Clear path to CDAKA, ISKA India, ISKA TN, CODISTA & TNTA tournaments.', img: 'assets/photos/anndlee-taekwondo-championship.webp', vaultKey: '' },
      { icon: '05', label: '05 · ALL AGES', heading: 'TRAINING FOR EVERYONE', desc: 'Welcoming kids, teens, adults, seniors, women and specialized coaching for dancers & athletes.', img: 'assets/photos/hero-kid-kick.webp', vaultKey: '' },
      { icon: '06', label: '06 · FOUR CENTRES', heading: 'MULTIPLE BRANCHES', desc: 'Train at NGGO Colony HQ, Narasimhanaickenpalayam, Koundampalayam & Sathyamangalam.', img: 'assets/photos/anndlee-team-india-gate.webp', vaultKey: '' },
      { icon: '07', label: '07 · EQUIPMENT', heading: 'ACADEMY EXPERIENCE', desc: 'Combat ring, tatami safety mats, heavy punching bags, gymnastics equipment & crash mats.', img: 'assets/photos/gallery-codista-hall.webp', vaultKey: '' }
    ],
    strengthCards: [
      { title: '4.8 RATING', desc: 'Trusted by 190+ Google reviews across Coimbatore & nearby centres.', linkText: 'Read Google Reviews ↗', url: REVIEWS_DEFAULT_URL },
      { title: 'OFFICIAL AFFILIATIONS', desc: 'CDAKA · ISKA India · ISKA TN · CODISTA · TNTA.', linkText: 'About Academy ↗', url: '#gate' },
      { title: 'WORLD CHAMPION LEADERSHIP', desc: 'Founded & coached directly by Master Anndlee Anand Kumar (3rd Dan).', linkText: 'Meet The Team ↗', url: '#leadership' },
      { title: 'SAFE FOR WOMEN & KIDS', desc: 'Supervised age groups, safety mats and confidence-building self-defence.', linkText: 'Book Free Trial ↗', url: '#eternity' },
      { title: 'AGES 4+', desc: 'Programs welcoming children, teens, adults and seniors at every level.', linkText: 'See 6 Sports ↗', url: '#lessons' }
    ],
    gallery: [
      { img: 'assets/photos/anndlee-iska-championship-team.webp', vaultKey: '', cat: 'International Competitions', cap: 'ISKA Championship Team Victory' },
      { img: 'assets/photos/anndlee-taekwondo-championship.webp', vaultKey: '', cat: 'Championships', cap: 'Taekwondo Championship Gold Squad' },
      { img: 'assets/photos/anndlee-team-india-gate.webp', vaultKey: '', cat: 'International Competitions', cap: 'Team India Martial Arts Contingent' },
      { img: 'assets/photos/hero-belt-grading.webp', vaultKey: '', cat: 'Belt Grading', cap: 'Official Belt Grading Milestone Ceremony' },
      { img: 'assets/photos/black-belts-dan.webp', vaultKey: '', cat: 'State & National Competitions', cap: 'Black Belt Dan Cohort & Medalist Squad' },
      { img: 'assets/photos/hero-kid-kick.webp', vaultKey: '', cat: 'Training', cap: 'Youth Kick Technique & Focus Drill' },
      { img: 'assets/photos/master-anndlee-kids-training.webp', vaultKey: '', cat: 'Training', cap: 'Master Anndlee Youth Training Session' },
      { img: 'assets/photos/gallery-grading-trophies.webp', vaultKey: '', cat: 'Belt Grading', cap: 'Belt Grading Trophies & Rank Recognition' },
      { img: 'assets/photos/gallery-kickboxing-victory.webp', vaultKey: '', cat: 'Championships', cap: 'Kickboxing Podium & Championship Honours' },
      { img: 'assets/photos/gallery-codista-hall.webp', vaultKey: '', cat: 'State & National Competitions', cap: 'CODISTA District & State Competition Hall' },
      { img: 'assets/photos/master-anndlee-family-medals.webp', vaultKey: '', cat: 'Academy Events', cap: 'Master Anndlee & Medal Winning Champions' },
      { img: 'assets/photos/gallery-certificate-ceremony.webp', vaultKey: '', cat: 'Academy Events', cap: 'Certificate Distribution & Student Recognition' }
    ],
    reviews: [
      { stars: '★★★★★', text: 'Parents across NGGO Colony, Thudiyalur & Koundampalayam highlight visible growth in children’s discipline, concentration, stamina and practical self-defence.', author: 'Parent Community Highlight', meta: 'Coimbatore Centres' },
      { stars: '★★★★★', text: 'Valued for offering six martial arts and sports disciplines under one unified fee structure with proper combat ring, tatami safety mats and attentive black belt coaches.', author: 'Training Standards Highlight', meta: 'Ages 4+ & Adults' },
      { stars: '★★★★★', text: 'Recognised affiliations with CDAKA, ISKA India, ISKA TN, CODISTA and TNTA support dedicated students through district, state and national championships.', author: 'Competitive Track Highlight', meta: '4.8 ★ Verified Rating' }
    ],
    faqs: [
      { q: 'Where are the academy branches located?', a: 'Our NGGO Colony Main Headquarters is at IV/320, Main Road, near NGGO Colony Four Corner, Ashokapuram, Thudiyalur, Coimbatore – 641022. Additional branches operate in Narasimhanaickenpalayam (641031), Koundampalayam (641030) and Sathyamangalam (638401, partnered with Green Turf Academy).' },
      { q: 'What 6 sports and martial arts are taught?', a: 'We teach Kickboxing, Taekwondo, Kung Fu, Boxing, Gymnastics and SILAMBAM - தமிழ் சிலம்பம் under Master Anndlee Anand Kumar, alongside practical self-defence and fitness.' },
      { q: 'Do I have to pay a separate fee for each martial art?', a: 'No. The academy follows one unified fee structure across all six training disciplines. Students can focus on one discipline or explore multiple programmes under the same membership fee, subject to schedule availability.' },
      { q: 'Can I choose only one or two martial arts?', a: 'Yes. Attending all six sports is not compulsory — you can specialize in one discipline, combine two, or pair martial arts with fitness based on your goals.' },
      { q: 'Is Anndlee Block Belt Academy officially affiliated?', a: 'Yes. Official affiliations include CDAKA, ISKA India, ISKA TN, CODISTA and Tamil Nadu Taekwondo Association (TNTA).' },
      { q: 'What are the benefits for school and college students?', a: 'Training in affiliated programmes supports participation in properly sanctioned competitions and earns recognised certificates and achievements that can be helpful for school and college sports records.' },
      { q: 'How do I book my free trial or doorstep personal training?', a: 'Click BOOK YOUR FREE TRIAL anywhere on this website, choose Academy Training or Personal Training at Your Location, and submit straight to WhatsApp (+91 95002 08272).' }
    ]
  };

  function mergeState(saved){
    var d = JSON.parse(JSON.stringify(DEFAULTS));
    if (!saved || typeof saved !== 'object') return d;
    if (typeof saved.updatedAt === 'number') d.updatedAt = saved.updatedAt;
    if (saved.logos && typeof saved.logos === 'object') Object.assign(d.logos, saved.logos);
    if (saved.personalPhoto && typeof saved.personalPhoto === 'object') Object.assign(d.personalPhoto, saved.personalPhoto);
    if (saved.hero && typeof saved.hero === 'object') Object.assign(d.hero, saved.hero);
    ['programmes','team','reels','cards','wdt7','strengthCards','gallery','reviews','faqs'].forEach(function(k){
      if (Array.isArray(saved[k]) && saved[k].length) d[k] = saved[k];
    });
    return d;
  }

  var state = mergeState(sanitizePlainObj(CONTENT));
  var activeProgrammeId = (state.programmes[0] && state.programmes[0].id) || 'kickboxing';
  var activeGalleryCat = 'All';
  var wdtShowAll = false;
  var lbItems = [];
  var lbIdx = 0;

  /* ---------------- 4. Global Back-to-Previous-Section Arrow (#back-prev-btn) ---------------- */
  var backBtn = document.getElementById('back-prev-btn');
  var navHistoryStack = [];

  function recordScrollOrigin(){
    var curY = window.scrollY || window.pageYOffset || 0;
    if (!navHistoryStack.length || Math.abs(navHistoryStack[navHistoryStack.length - 1] - curY) > 100) {
      navHistoryStack.push(curY);
      if (navHistoryStack.length > 20) navHistoryStack.shift();
    }
    if (backBtn) backBtn.classList.add('is-visible');
  }

  document.addEventListener('click', function(ev){
    var a = ev.target.closest('a[href^="#"], [data-jump-prog]');
    if (!a) return;
    var hr = a.getAttribute('href') || '';
    if (hr.length > 1) recordScrollOrigin();
    var jp = a.getAttribute('data-jump-prog');
    if (jp) {
      activeProgrammeId = jp;
      renderProgrammes();
      var det = document.getElementById('programme-details');
      if (det) setTimeout(function(){ det.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 40);
    }
  });

  window.addEventListener('scroll', function(){
    if (backBtn) backBtn.classList.toggle('is-visible', navHistoryStack.length > 0 || (window.scrollY || 0) > 520);
  }, { passive: true });

  if (backBtn) {
    backBtn.addEventListener('click', function(){
      if (navHistoryStack.length) {
        var prevY = navHistoryStack.pop();
        window.scrollTo({ top: prevY, behavior: 'smooth' });
        if (!navHistoryStack.length && (window.scrollY || 0) <= 520) backBtn.classList.remove('is-visible');
      } else if (document.referrer && document.referrer.indexOf(location.host) !== -1) {
        window.history.back();
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  /* ---------------- 5. Renderers for ALL Photo & Video Sections ---------------- */
  function resolveMediaSrc(item, isVideo, customKey){
    if (!item) return Promise.resolve('');
    var direct = safeUrl(isVideo ? item.src : (item.img || item.avatar), true);
    var vkey = customKey || item.vaultKey;
    if (vkey) {
      return vaultGetUrl(vkey).then(function(res){ return (res && res.url) ? res.url : direct; });
    }
    return Promise.resolve(direct);
  }

  function renderHeroAndLogos(){
    var lg = state.logos || DEFAULTS.logos;
    resolveMediaSrc({ img: lg.main }, false, lg.mainVaultKey).then(function(u){
      if (u) document.querySelectorAll('[data-cms-main-logo]').forEach(function(im){ im.src = u; });
    });
    resolveMediaSrc({ img: lg.kb }, false, lg.kbVaultKey).then(function(u){
      if (u) document.querySelectorAll('[data-cms-kb-logo]').forEach(function(im){ im.src = u; });
    });

    if (state.personalPhoto) {
      var ptImg = document.getElementById('pt-spotlight-img');
      if (ptImg) {
        resolveMediaSrc(state.personalPhoto, false).then(function(u){ if (u) ptImg.src = u; });
      }
    }

    var h = state.hero;
    var wb = document.getElementById('hero-wing-text'); if (wb) wb.textContent = h.wingBadge;
    var hs = document.getElementById('hero-sub-copy'); if (hs) hs.textContent = h.sub;
    var ha = document.getElementById('hero-age-line'); if (ha) ha.textContent = h.ageLine;
    var hb = document.getElementById('hero-cta-btn'); if (hb) hb.textContent = h.ctaText;
    var hr = document.getElementById('hero-rating-text');
    if (hr) hr.textContent = h.ratingValue + ' ★ · ' + h.reviewCount + ' Google Reviews';
    var hlink = document.getElementById('hero-rating-link');
    if (hlink) hlink.href = safeUrl(h.reviewsUrl) || REVIEWS_DEFAULT_URL;

    (h.cards || []).forEach(function(card, idx){
      var cap = document.getElementById('hero-cap-' + idx); if (cap) cap.textContent = card.title;
      var sub = document.getElementById('hero-subcap-' + idx); if (sub) sub.textContent = card.tag;
      var img = document.getElementById('hero-img-' + idx);
      if (img) {
        resolveMediaSrc(card, false).then(function(url){
          if (url && img.getAttribute('src') !== url) {
            img.src = url;
            if (typeof window.__anndleeMountAllCloth === 'function') setTimeout(window.__anndleeMountAllCloth, 60);
          }
        });
      }
    });
  }

  function renderAchievements(){
    var el = document.getElementById('ach-grid');
    if (!el) return;
    el.innerHTML = ACHIEVEMENT_COUNTERS.map(function(c){
      return '<article class="ach-card"><b>' + esc(c.val) + '</b><p>' + esc(c.txt) + '</p></article>';
    }).join('');
  }

  function wireReelControls(container){
    container.querySelectorAll('.reel-fr').forEach(function(fr){
      var vid = fr.querySelector('video');
      var muteBtn = fr.querySelector('[data-reel-mute]');
      var fsBtn = fr.querySelector('[data-reel-fs]');
      if (!vid) return;
      if (muteBtn) {
        muteBtn.addEventListener('click', function(ev){
          ev.stopPropagation();
          vid.muted = !vid.muted;
          if (!vid.muted) { vid.volume = 0.8; vid.play().catch(function(){}); }
          muteBtn.textContent = vid.muted ? '🔇' : '🔊';
        });
      }
      if (fsBtn) {
        fsBtn.addEventListener('click', function(ev){
          ev.stopPropagation();
          openVideoLightbox(vid.currentSrc || vid.getAttribute('src') || '', fsBtn.dataset.title, fsBtn.dataset.sub);
        });
      }
    });
  }

  function renderReelsAndCards(){
    var top = document.getElementById('v-stage-top');
    var bot = document.getElementById('v-stage-bot');
    var list = (state.reels || []).slice(0, 5);
    var firstThree = list.slice(0, 3);
    var lastTwo = list.slice(3, 5);

    var buildCard = function(r, idx){
      var safeSrc = safeUrl(r.src, true);
      return '<article class="reel-card">' +
        '<div class="reel-fr cloth-fallback-wave" data-cloth="reel-' + idx + '">' +
        '<video autoplay loop muted playsinline webkit-playsinline preload="metadata" data-reel-idx="' + idx + '" src="' + esc(safeSrc) + '"></video>' +
        '<div class="reel-tools">' +
        '<button type="button" class="reel-ico" data-reel-mute aria-label="Toggle reel audio">🔇</button>' +
        '<button type="button" class="reel-ico" data-reel-fs data-title="' + esc(r.title) + '" data-sub="' + esc(r.sub) + '" aria-label="Watch full reel">⛶</button>' +
        '</div>' +
        '<div class="reel-lab"><b>' + esc(r.title) + '</b><span>' + esc(r.sub) + '</span></div>' +
        '</div>' +
        '<div class="reel-meta"><span>' + esc(r.tag) + '</span><span>0' + (idx + 1) + '</span></div>' +
        '</article>';
    };

    if (top) { top.innerHTML = firstThree.map(function(r, i){ return buildCard(r, i); }).join(''); wireReelControls(top); }
    if (bot) {
      bot.style.display = lastTwo.length ? 'grid' : 'none';
      bot.innerHTML = lastTwo.map(function(r, i){ return buildCard(r, i + 3); }).join('');
      wireReelControls(bot);
    }

    list.forEach(function(r, idx){
      if (r.vaultKey) {
        vaultGetUrl(r.vaultKey).then(function(res){
          if (!res || !res.url) return;
          var v = document.querySelector('video[data-reel-idx="' + idx + '"]');
          if (v) { v.src = res.url; v.play().catch(function(){}); }
        });
      }
    });

    var rc = document.getElementById('rise-cards');
    if (rc) {
      rc.innerHTML = (state.cards || []).map(function(c, idx){
        var imgUrl = safeUrl(c.img, true) || firstBankPhoto();
        return '<article class="rise-card" data-cloth-wrap data-rise-idx="' + idx + '">' +
          '<img src="' + esc(imgUrl) + '" alt="' + esc(c.title) + '" loading="lazy">' +
          '<div class="rise-cap"><b>' + esc(c.title) + '</b><span>' + esc(c.sub) + '</span></div>' +
          '</article>';
      }).join('');
      state.cards.forEach(function(c, idx){
        if (c.vaultKey) {
          vaultGetUrl(c.vaultKey).then(function(res){
            var im = rc.querySelector('[data-rise-idx="' + idx + '"] img');
            if (im && res && res.url) im.src = res.url;
          });
        }
      });
    }
  }

  function renderProgrammes(){
    var grid = document.getElementById('prog-cards-grid');
    var tabs = document.getElementById('prog-detail-tabs');
    var stage = document.getElementById('prog-detail-stage');
    if (!grid || !tabs || !stage) return;

    var list = state.programmes || DEFAULTS.programmes;
    grid.innerHTML = list.map(function(p){
      var act = p.id === activeProgrammeId ? ' is-active' : '';
      var tamilHtml = p.tamil ? '<p class="prog-tamil-sub">' + esc(p.tamil) + '</p>' : '';
      var kbMark = p.isKB ? '<img class="prog-kb-mark" data-cms-kb-logo src="' + esc(safeUrl(state.logos ? state.logos.kb : 'assets/photos/anndlee-kickboxing-logo-new.png', true)) + '" alt="Kickboxing Wing">' : '';
      return '<article class="prog-card' + act + '" data-select-prog="' + esc(p.id) + '" tabindex="0" role="button">' +
        '<div class="prog-card-media">' +
        '<span class="prog-num-tag">' + esc(p.num) + ' · ' + esc(p.subtitle) + '</span>' + kbMark +
        '<img src="' + esc(safeUrl(p.img, true) || firstBankPhoto()) + '" alt="' + esc(p.title) + ' Training at Anndlee Block Belt Academy" data-prog-img="' + esc(p.id) + '" loading="lazy">' +
        '</div>' +
        '<div class="prog-card-body">' +
        '<h3>' + esc(p.title) + '</h3>' + tamilHtml +
        '<p class="prog-intro">' + esc(p.intro) + '</p>' +
        '<div class="prog-card-ft"><span class="prog-detail-link">View Training &amp; Events ↓</span><span class="prog-trial-mini" data-trial-prog="' + esc(p.title) + '">Free Trial</span></div>' +
        '</div></article>';
    }).join('');

    tabs.innerHTML = list.map(function(p){
      return '<button type="button" class="prog-dtab' + (p.id === activeProgrammeId ? ' on' : '') + '" data-dtab="' + esc(p.id) + '">' + esc(p.title) + '</button>';
    }).join('');

    var sel = list.find(function(p){ return p.id === activeProgrammeId; }) || list[0];
    stage.innerHTML = '<div class="prog-detail-grid">' +
      '<div class="prog-detail-img"><img id="prog-det-img" src="' + esc(safeUrl(sel.img, true) || firstBankPhoto()) + '" alt="' + esc(sel.title) + '"></div>' +
      '<div class="prog-detail-copy">' +
      '<h4>' + esc(sel.title) + '</h4>' +
      (sel.tamil ? '<p class="prog-tamil-sub" style="font-size:14px;margin-bottom:10px;">' + esc(sel.tamil) + '</p>' : '') +
      '<p style="color:#d5ddd7;font-size:14.5px;line-height:1.65;">' + esc(sel.intro) + '</p>' +
      '<div class="prog-detail-specs">' +
      '<div class="prog-spec-row"><b>Training</b>' + esc(sel.training) + '</div>' +
      '<div class="prog-spec-row"><b>Benefits</b>' + esc(sel.benefits) + '</div>' +
      '<div class="prog-spec-row"><b>Events &amp; Body Recognition</b>' + esc(sel.events) + '</div>' +
      '</div>' +
      '<button type="button" class="hero-book" data-open-reg="academy" data-pref-prog="' + esc(sel.title) + '">BOOK YOUR FREE TRIAL →</button>' +
      '</div></div>';

    list.forEach(function(p){
      if (p.vaultKey) {
        vaultGetUrl(p.vaultKey).then(function(res){
          if (!res || !res.url) return;
          var im = grid.querySelector('[data-prog-img="' + p.id + '"]');
          if (im) im.src = res.url;
          if (p.id === sel.id) {
            var di = document.getElementById('prog-det-img');
            if (di) di.src = res.url;
          }
        });
      }
    });

    grid.querySelectorAll('[data-select-prog]').forEach(function(card){
      card.addEventListener('click', function(ev){
        var tp = ev.target.closest('[data-trial-prog]');
        if (tp) { ev.stopPropagation(); openBookingModal('academy', { programme: tp.getAttribute('data-trial-prog') }); return; }
        activeProgrammeId = card.getAttribute('data-select-prog');
        renderProgrammes();
        var det = document.getElementById('programme-details');
        if (det) { recordScrollOrigin(); det.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      });
    });

    tabs.querySelectorAll('[data-dtab]').forEach(function(btn){
      btn.addEventListener('click', function(){ activeProgrammeId = btn.getAttribute('data-dtab'); renderProgrammes(); });
    });
  }

  function renderJourney(){
    var g = document.getElementById('journey-grid');
    if (!g) return;
    g.innerHTML = JOURNEY_LEVELS.map(function(j){
      return '<article class="journey-card"><b>' + esc(j.lvl) + '</b><p>' + esc(j.desc) + '</p></article>';
    }).join('');
  }

  function renderTeam(){
    var el = document.getElementById('team-render');
    if (!el) return;
    var list = state.team || [];
    var masters = list.filter(function(m){ return m.isMaster; });
    var coaches = list.filter(function(m){ return !m.isMaster; });

    var buildCard = function(m, idx, isM){
      var initials = String(m.name || 'AA').split(/\s+/).slice(0,2).map(function(w){ return w[0] || ''; }).join('').toUpperCase();
      var av = safeUrl(m.avatar, true);
      var avHtml = av ? '<img src="' + esc(av) + '" alt="' + esc(m.name) + '" data-coach-img="' + idx + '" loading="lazy">' : '<span style="font-size:18px;font-weight:700;color:var(--gold-soft);">' + esc(initials) + '</span>';
      var credsHtml = (m.creds || []).map(function(c){ return '<li>' + esc(c) + '</li>'; }).join('');
      return '<article class="team-card' + (isM ? ' team-card--master' : '') + '">' +
        '<div class="team-top-row"><div class="team-avatar">' + avHtml + '</div><div><h4>' + esc(m.name) + '</h4><p class="team-role">' + esc(m.role) + '</p></div></div>' +
        (credsHtml ? '<ul class="team-creds">' + credsHtml + '</ul>' : '') +
        '</article>';
    };

    el.innerHTML =
      (masters.length ? '<div class="team-master-row">' + masters.map(function(m){ return buildCard(m, list.indexOf(m), true); }).join('') + '</div>' : '') +
      '<div class="team-coaches-grid">' + coaches.map(function(m){ return buildCard(m, list.indexOf(m), false); }).join('') + '</div>';

    list.forEach(function(m, i){
      if (m.vaultKey) {
        vaultGetUrl(m.vaultKey).then(function(res){
          var im = el.querySelector('[data-coach-img="' + i + '"]');
          if (im && res && res.url) im.src = res.url;
        });
      }
    });
  }

  function renderGallery(){
    var fEl = document.getElementById('gal-filters');
    var gEl = document.getElementById('gal-grid');
    var sEl = document.getElementById('gal-status');
    if (!fEl || !gEl) return;

    fEl.innerHTML = GALLERY_CATEGORIES.map(function(cat){
      return '<button type="button" class="gal-filter-btn' + (cat === activeGalleryCat ? ' on' : '') + '" data-gcat="' + esc(cat) + '">' + esc(cat) + '</button>';
    }).join('');

    fEl.querySelectorAll('[data-gcat]').forEach(function(btn){
      btn.addEventListener('click', function(){ activeGalleryCat = btn.getAttribute('data-gcat'); renderGallery(); });
    });

    var items = state.gallery || [];
    var filtered = activeGalleryCat === 'All' ? items : items.filter(function(it){ return it.cat === activeGalleryCat; });
    lbItems = filtered;
    if (sEl) sEl.textContent = 'Showing ' + filtered.length + ' photo' + (filtered.length === 1 ? '' : 's') + ' · ' + activeGalleryCat;

    gEl.innerHTML = filtered.map(function(it, idx){
      var src = safeUrl(it.img, true) || firstBankPhoto();
      return '<article class="gal-item" data-gidx="' + idx + '" tabindex="0" role="button">' +
        '<img src="' + esc(src) + '" alt="' + esc(it.cap) + '" data-gal-item="' + idx + '" loading="lazy">' +
        '<div class="gal-cap"><b>' + esc(it.cap) + '</b><span>' + esc(it.cat) + '</span></div>' +
        '</article>';
    }).join('');

    filtered.forEach(function(it, idx){
      if (it.vaultKey) {
        vaultGetUrl(it.vaultKey).then(function(res){
          var im = gEl.querySelector('[data-gal-item="' + idx + '"]');
          if (im && res && res.url) { im.src = res.url; it._resolved = res.url; }
        });
      }
      var card = gEl.querySelector('[data-gidx="' + idx + '"]');
      if (card) card.addEventListener('click', function(){ openPhotoLightbox(idx); });
    });
  }

  function renderWhyAndStrength(){
    var grid = document.getElementById('wdt-photos-grid');
    var tBtn = document.getElementById('wdt-toggle-btn');
    var sGrid = document.getElementById('strength-grid');
    if (grid) {
      grid.classList.toggle('show-all-7', !!wdtShowAll);
      grid.classList.add('rv-in');
      grid.innerHTML = (state.wdt7 || []).map(function(w, idx){
        var extra = idx >= 5 ? ' is-carousel-extra' : '';
        var src = safeUrl(w.img, true) || firstBankPhoto();
        return '<article class="wdt-photo-card' + extra + '" data-wdt-idx="' + idx + '" tabindex="0" role="button">' +
          '<div class="wdt-photo-media"><span class="wdt-theme-ico">' + esc(w.icon) + '</span><img src="' + esc(src) + '" alt="' + esc(w.heading) + '" data-wdt-img="' + idx + '" loading="lazy"></div>' +
          '<div class="wdt-photo-cap"><span>' + esc(w.label) + '</span><b>' + esc(w.heading) + '</b><small>' + esc(w.desc) + '</small></div>' +
          '</article>';
      }).join('');

      (state.wdt7 || []).forEach(function(w, idx){
        if (w.vaultKey) {
          vaultGetUrl(w.vaultKey).then(function(res){
            var im = grid.querySelector('[data-wdt-img="' + idx + '"]');
            if (im && res && res.url) { im.src = res.url; w._resolved = res.url; }
          });
        }
        var card = grid.querySelector('[data-wdt-idx="' + idx + '"]');
        if (card) card.addEventListener('click', function(){
          lbItems = (state.wdt7 || []).map(function(x){ return { img: x._resolved || x.img, cap: x.heading + ' — ' + x.desc, cat: x.label }; });
          openPhotoLightbox(idx);
        });
      });
    }
    if (tBtn) {
      tBtn.textContent = wdtShowAll ? 'Show 5 Highlights ↑' : 'Show All 7 Highlights ↓';
      tBtn.setAttribute('aria-expanded', wdtShowAll ? 'true' : 'false');
    }
    if (sGrid) {
      sGrid.innerHTML = (state.strengthCards || []).map(function(sc){
        var href = safeUrl(sc.url) || '#hero';
        var ext = href.indexOf('http') === 0 ? ' target="_blank" rel="noopener noreferrer"' : '';
        return '<article class="strength-card"><b>' + esc(sc.title) + '</b><p>' + esc(sc.desc) + '</p>' +
          (sc.linkText ? '<a href="' + esc(href) + '"' + ext + '>' + esc(sc.linkText) + '</a>' : '') + '</article>';
      }).join('');
    }
  }

  var wdtToggle = document.getElementById('wdt-toggle-btn');
  if (wdtToggle) {
    wdtToggle.addEventListener('click', function(){
      wdtShowAll = !wdtShowAll;
      renderWhyAndStrength();
      try { if (typeof window.__measureAnchors === 'function') window.__measureAnchors(); } catch(e){}
    });
  }

  function renderReviews(){
    var rList = document.getElementById('reviews-list');
    var bTitle = document.getElementById('rv-badge-title');
    var gBtn = document.getElementById('rv-gmap-btn');
    if (bTitle) bTitle.textContent = state.hero.ratingValue + ' ★ Verified Rating · ' + state.hero.reviewCount + ' Google Reviews';
    if (gBtn) gBtn.href = safeUrl(state.hero.reviewsUrl) || REVIEWS_DEFAULT_URL;
    if (rList) {
      rList.innerHTML = (state.reviews || []).map(function(rv){
        return '<article class="rc-item"><div><div class="rc-stars" aria-label="5 stars">' + esc(rv.stars || '★★★★★') + '</div><p>' + esc(rv.text) + '</p></div>' +
          '<div class="rc-auth"><span>' + esc(rv.author) + '</span><span>' + esc(rv.meta) + '</span></div></article>';
      }).join('');
    }
  }

  function renderBranches(){
    var bGrid = document.getElementById('branches-grid');
    var mSw = document.getElementById('map-switcher');
    var iframe = document.getElementById('branch-map-iframe');
    if (bGrid) {
      bGrid.innerHTML = BRANCHES_DATA.map(function(b){
        return '<article class="branch-card"><small>' + esc(b.badge) + '</small><h3>' + esc(b.name) + '</h3><p>' + esc(b.address) + '</p>' +
          '<p style="font-size:12.5px;color:#aeb7b1;"><b>Programmes:</b> ' + esc(b.progs) + '</p>' +
          '<p style="font-size:12.5px;color:var(--gold-soft);"><b>Contact:</b> ' + esc(b.phone) + '</p>' +
          '<div class="branch-acts"><a class="branch-btn" href="' + esc(b.mapUrl) + '" target="_blank" rel="noopener noreferrer">Open on Google Maps ↗</a>' +
          '<button type="button" class="branch-btn primary" data-enquire-branch="' + esc(b.selectVal) + '">ENQUIRE →</button></div></article>';
      }).join('');

      bGrid.querySelectorAll('[data-enquire-branch]').forEach(function(btn){
        btn.addEventListener('click', function(){ openBookingModal('academy', { branch: btn.getAttribute('data-enquire-branch') }); });
      });
    }
    if (mSw && iframe) {
      mSw.innerHTML = BRANCHES_DATA.map(function(b, idx){
        return '<button type="button" class="map-pin-btn' + (idx === 0 ? ' on' : '') + '" data-map-idx="' + idx + '">' + esc(b.name.replace(' Branch','')) + '</button>';
      }).join('');
      mSw.querySelectorAll('[data-map-idx]').forEach(function(btn){
        btn.addEventListener('click', function(){
          mSw.querySelectorAll('.map-pin-btn').forEach(function(x){ x.classList.remove('on'); });
          btn.classList.add('on');
          var br = BRANCHES_DATA[+btn.getAttribute('data-map-idx')];
          if (br) iframe.src = br.embedUrl;
        });
      });
    }
  }

  function renderFaqs(){
    var fGrid = document.getElementById('faq-grid');
    if (!fGrid) return;
    fGrid.innerHTML = (state.faqs || []).map(function(f, idx){
      return '<details class="faq-item"' + (idx === 0 ? ' open' : '') + '><summary>' + esc(f.q) + '</summary><p>' + esc(f.a) + '</p></details>';
    }).join('');
  }

  /* phone, WhatsApp and social links everywhere on the page follow the published Academy details */
  function applySettings(){
    var phone = String(SETTINGS.phone || ''), tel = '+' + phone.replace(/\D/g, '');
    if (tel.length > 8) document.querySelectorAll('a[href^="tel:"]').forEach(function(a){
      a.href = 'tel:' + tel;
      a.childNodes.forEach(function(n){ if (n.nodeType === 3 && /\+?\d[\d ]{8,}/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\+?\d[\d ]{8,}\d/, phone); });
    });
    if (WA_PHONE) document.querySelectorAll('a[href*="wa.me/"]').forEach(function(a){ a.href = a.href.replace(/wa\.me\/\d+/, 'wa.me/' + WA_PHONE); });
    [['instagram.com', SETTINGS.instagram], ['youtube.com', SETTINGS.youtube], ['facebook.com', SETTINGS.facebook]].forEach(function(pair){
      var u = safeUrl(pair[1] || '');
      document.querySelectorAll('a[href*="' + pair[0] + '"]').forEach(function(a){ if (/^https:/.test(u)) a.href = u; else if (pair[1] === '') a.style.display = 'none'; });
    });
  }

  function renderAll(){
    try { applySettings(); } catch(e){}
    renderHeroAndLogos();
    renderAchievements();
    renderReelsAndCards();
    renderProgrammes();
    renderJourney();
    renderTeam();
    renderGallery();
    renderWhyAndStrength();
    renderReviews();
    renderBranches();
    renderFaqs();
    try {
      if (typeof window.__measureAnchors === 'function') window.__measureAnchors();
      if (typeof window.__anndleeMountAllCloth === 'function') setTimeout(window.__anndleeMountAllCloth, 120);
    } catch(e){}
  }

  /* ---------------- 6. Modals & Lightbox Handlers ---------------- */
  var vhdModal = document.getElementById('vhd-modal');
  var vhdVideo = document.getElementById('vhd-video');
  var vhdTitle = document.getElementById('vhd-title');
  var vhdSub = document.getElementById('vhd-sub');

  function openVideoLightbox(src, title, sub){
    if (!vhdModal || !vhdVideo || !src) return;
    vhdTitle.textContent = title || 'Academy Highlight Reel';
    vhdSub.textContent = sub || 'Anndlee Block Belt Academy · Coimbatore';
    vhdVideo.src = src;
    vhdModal.classList.add('open');
    syncModalLock();
    vhdVideo.play().catch(function(){});
  }
  function closeVideoLightbox(){
    if (!vhdModal) return;
    vhdModal.classList.remove('open');
    syncModalLock();
    if (vhdVideo) { vhdVideo.pause(); vhdVideo.removeAttribute('src'); vhdVideo.load(); }
  }
  if (document.getElementById('vhd-close')) document.getElementById('vhd-close').addEventListener('click', closeVideoLightbox);
  if (vhdModal) vhdModal.addEventListener('click', function(e){ if (e.target === vhdModal) closeVideoLightbox(); });

  var galLb = document.getElementById('gal-lb');
  var galLbImg = document.getElementById('gal-lb-img');
  var galLbCap = document.getElementById('gal-lb-cap');
  var galLbCat = document.getElementById('gal-lb-cat');

  function showPhotoLbIdx(idx){
    if (!lbItems.length) return;
    lbIdx = (idx + lbItems.length) % lbItems.length;
    var item = lbItems[lbIdx];
    galLbImg.src = safeUrl(item._resolved || item.img, true);
    galLbCap.textContent = item.cap || '';
    galLbCat.textContent = item.cat || '';
  }
  function openPhotoLightbox(idx){
    if (!galLb || !lbItems.length) return;
    showPhotoLbIdx(idx);
    galLb.classList.add('open');
    syncModalLock();
  }
  function closePhotoLightbox(){
    if (!galLb) return;
    galLb.classList.remove('open');
    syncModalLock();
  }
  if (document.getElementById('gal-lb-prev')) document.getElementById('gal-lb-prev').addEventListener('click', function(){ showPhotoLbIdx(lbIdx - 1); });
  if (document.getElementById('gal-lb-next')) document.getElementById('gal-lb-next').addEventListener('click', function(){ showPhotoLbIdx(lbIdx + 1); });
  if (document.getElementById('gal-lb-close')) document.getElementById('gal-lb-close').addEventListener('click', closePhotoLightbox);
  if (galLb) galLb.addEventListener('click', function(e){ if (e.target === galLb) closePhotoLightbox(); });

  var bookModal = document.getElementById('book-modal');
  var fAcad = document.getElementById('reg-form-academy');
  var fPers = document.getElementById('reg-form-personal');

  function switchRegTab(tab){
    document.querySelectorAll('[data-reg-tab]').forEach(function(b){
      var on = b.getAttribute('data-reg-tab') === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (fAcad) fAcad.classList.toggle('on', tab === 'academy');
    if (fPers) fPers.classList.toggle('on', tab === 'personal');
  }

  function openBookingModal(pathMode, opts){
    if (!bookModal) return;
    switchRegTab(pathMode === 'personal' ? 'personal' : 'academy');
    if (opts && opts.branch && document.getElementById('reg-branch-select')) document.getElementById('reg-branch-select').value = opts.branch;
    if (opts && opts.programme && fAcad) {
      fAcad.querySelectorAll('input[name="prog"]').forEach(function(cb){
        cb.checked = cb.value.toLowerCase().indexOf(opts.programme.split(' ')[0].toLowerCase()) !== -1;
      });
    }
    bookModal.classList.add('open');
    syncModalLock();
  }
  function closeBookingModal(){
    if (!bookModal) return;
    bookModal.classList.remove('open');
    syncModalLock();
  }

  document.addEventListener('click', function(ev){
    var trig = ev.target.closest('[data-open-reg]');
    if (!trig) return;
    ev.preventDefault();
    var nav = document.getElementById('nav');
    if (nav) nav.classList.remove('menu-open');
    var br = document.getElementById('burger');
    if (br) { br.classList.remove('active'); br.setAttribute('aria-expanded', 'false'); }
    document.documentElement.classList.remove('nav-open');
    openBookingModal(trig.getAttribute('data-open-reg'), { programme: trig.getAttribute('data-pref-prog') || '' });
  });

  document.querySelectorAll('[data-reg-tab]').forEach(function(b){
    b.addEventListener('click', function(){ switchRegTab(b.getAttribute('data-reg-tab')); });
  });
  if (document.getElementById('reg-close')) document.getElementById('reg-close').addEventListener('click', closeBookingModal);
  if (bookModal) bookModal.addEventListener('click', function(e){ if (e.target === bookModal) closeBookingModal(); });

  if (fAcad) {
    fAcad.addEventListener('submit', function(ev){
      ev.preventDefault();
      var err = document.getElementById('reg-err-acad');
      var name = fAcad.name.value.trim(), age = fAcad.age.value.trim(), phone = fAcad.phone.value.trim();
      var progs = [];
      fAcad.querySelectorAll('input[name="prog"]:checked').forEach(function(c){ progs.push(c.value); });
      var branch = fAcad.branch.value, note = fAcad.note.value.trim();
      if (!name || !age || !phone) { err.textContent = 'Please enter Name, Age (4+) and WhatsApp Number.'; return; }
      if (!progs.length) { err.textContent = 'Please select at least one programme.'; return; }
      err.textContent = '';
      var msg = '*FREE TRIAL BOOKING — ACADEMY TRAINING*\nAnndlee Block Belt Academy\n\nName: ' + name + '\nAge: ' + age + '\nWhatsApp Number: ' + phone +
        '\nProgramme(s): ' + progs.join(', ') + '\nBranch: ' + branch +
        '\n(Includes Trial + Flexible Multi-Sport Option Under One Unified Fee)' + (note ? '\nMessage: ' + note : '');
      window.open('https://wa.me/' + WA_PHONE + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
      closeBookingModal();
    });
  }

  if (fPers) {
    fPers.addEventListener('submit', function(ev){
      ev.preventDefault();
      var err = document.getElementById('reg-err-pers');
      var name = fPers.name.value.trim(), phone = fPers.phone.value.trim(), loctype = fPers.loctype.value, area = fPers.area.value.trim();
      var program = fPers.program.value, schedule = fPers.schedule.value.trim(), note = fPers.note.value.trim();
      if (!name || !phone || !area || !schedule) { err.textContent = 'Please fill in Name, WhatsApp Number, Area in Coimbatore and Preferred Day/Time.'; return; }
      err.textContent = '';
      var msg = '*PERSONAL TRAINING AT YOUR LOCATION ENQUIRY*\nAnndlee Block Belt Academy\n\nName: ' + name + '\nWhatsApp Number: ' + phone +
        '\nLocation Type: ' + loctype + '\nArea in Coimbatore: ' + area + '\nProgramme Interest: ' + program + '\nPreferred Day / Time: ' + schedule +
        (note ? '\nMessage: ' + note : '');
      window.open('https://wa.me/' + WA_PHONE + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
      closeBookingModal();
    });
  }

  renderAll();
})();
