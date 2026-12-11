try { var th = JSON.parse(localStorage.getItem('nr.theme')); document.documentElement.dataset.theme = th || 'dark'; } catch (e) { document.documentElement.dataset.theme = 'dark'; }
