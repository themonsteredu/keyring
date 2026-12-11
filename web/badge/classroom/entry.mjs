const url = new URL(location.href);
if (['eye','mood','tab'].some(key => url.searchParams.has(key))) {
  url.pathname='/badge/studio/';
  location.replace(url);
} else if (url.searchParams.has('code')) {
  url.pathname='/badge/classroom/';
  location.replace(url);
}
const code=document.getElementById('join-code');
code.addEventListener('input',()=>{ code.value=code.value.toUpperCase().replace(/\s/g,''); });
document.getElementById('join-form').addEventListener('submit',event=>{
  event.preventDefault();
  location.assign('/badge/classroom/?'+new URLSearchParams({code:code.value.trim().toUpperCase()}));
});
