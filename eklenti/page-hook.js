// Site PDF'i yeni sekmede açar. Araç PDF beklerken o sekme yerine dosyayı content.js'e veririz.
(() => {
  const open = window.open;
  window.open = function (url, ...rest) {
    if (document.documentElement.dataset.fcCapture !== '1' || !String(url).startsWith('blob:')) {
      return open.call(this, url, ...rest);
    }
    fetch(url).then(r => r.blob()).then(b => {
      const fr = new FileReader();
      fr.onload = () => window.postMessage({ fcPdf: fr.result }, location.origin);
      fr.readAsDataURL(b);
    });
    return null;
  };
})();
