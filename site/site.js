// Points the main button and the list at the visitor's own kind of device. The page works without it.
const agent = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
const os = /android|iphone|ipad/i.test(agent) || (/mac/i.test(agent) && touch) ? 'phone' : /windows/i.test(agent) ? 'windows' : /mac/i.test(agent) ? 'mac' : /linux/i.test(agent) ? (/aarch64|arm/i.test(agent) ? 'linux-arm' : 'linux') : '';
for (const item of document.querySelectorAll(`.files [data-os="${os}"]`)) item.classList.add('yours');
const mine = document.getElementById('mine');
if (os === 'phone') { mine.textContent = 'See an example'; mine.href = 'check/#example'; }
else if (os === 'mac') mine.textContent = 'Download for Mac'; // two kinds of Mac, so the list decides
else if (os) { mine.textContent = os === 'windows' ? 'Download for Windows' : 'Download for Linux'; mine.href = document.querySelector('.yours a').href; }
