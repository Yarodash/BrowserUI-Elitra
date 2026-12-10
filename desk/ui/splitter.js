const b = document.body;
b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); b.classList.add('d'); });
b.addEventListener('pointermove', (e) => { if (b.hasPointerCapture(e.pointerId)) window.desk.drag(e.screenX); });
b.addEventListener('pointerup', (e) => { b.releasePointerCapture(e.pointerId); b.classList.remove('d'); window.desk.drag(null); });
