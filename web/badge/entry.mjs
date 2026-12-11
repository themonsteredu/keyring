// Loaded only by the hosted studio. The legacy ESP32 serves its own HTTP UI.
if (window.isSecureContext) {
  const link = document.createElement('a');
  link.className = 'button secondary';
  link.href = '/badge/studio/';
  link.textContent = '원형 표정 키링 열기';
  document.querySelector('#customize-panel .save-area')?.before(link);
  document.querySelector('#customize-panel').addEventListener('change', (event) => {
    if (!['emotion', 'character'].includes(event.target.name)) return;
    const eye = document.querySelector('input[name="character"]:checked')?.value;
    const mood = document.querySelector('input[name="emotion"]:checked')?.value;
    if (eye && mood) link.href = '/badge/studio/?' + new URLSearchParams({eye, mood});
  });
}
