
(function(){
  try {
    var nav = window.navigator || {}, ua = nav.userAgent || '';
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);
    var isAndroid = /Android/i.test(ua);
    window.__ANNDLEE_ENV__ = { isIOS: isIOS, isAndroid: isAndroid };
    if (isIOS) document.documentElement.classList.add('is-ios');
    if (isAndroid) document.documentElement.classList.add('is-android');
    var setVH = function(){
      var h = window.innerHeight || document.documentElement.clientHeight || 800;
      document.documentElement.style.setProperty('--app-vh', (h * 0.01).toFixed(2) + 'px');
    };
    setVH();
    window.addEventListener('resize', setVH, { passive: true });
    window.addEventListener('orientationchange', function(){ setTimeout(setVH, 180); setTimeout(setVH, 500); }, { passive: true });
  } catch (e) {}
})();
function __threeuiStorageImage(...args){
  var image = new Image(...args);
  image.decoding = 'async';
  return image;
}
