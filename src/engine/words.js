// Plain-language descriptions. `quiet` means Chrome's own documentation lists no warning
// for that permission, so an update can add it without the browser asking you.
// level: 3 worth a look, 2 good to know, 1 routine.
export const PERMISSIONS = {
  __proto__: null, // an extension may ask for a "constructor"
  cookies: { can: 'read and change cookies, which keep you signed in to websites', level: 3, quiet: true },
  history: { can: 'read and change your browsing history', level: 3 },
  bookmarks: { can: 'read and change your bookmarks', level: 3 },
  debugger: { can: 'take full control of web pages, as developer tools do', level: 3 },
  nativeMessaging: { can: 'talk to programs installed on your computer', level: 3 },
  proxy: { can: 'send all your browsing through another server', level: 3 },
  management: { can: 'see and switch off your other extensions', level: 3 },
  clipboardRead: { can: 'read what you copy', level: 3 },
  desktopCapture: { can: 'record your screen, after you pick a window', level: 3 },
  tabCapture: { can: 'record the picture and sound of a tab', level: 3 },
  pageCapture: { can: 'save complete copies of pages you visit', level: 3 },
  privacy: { can: 'change the browser’s privacy settings', level: 3 },
  contentSettings: { can: 'change which sites may use cookies, camera and scripts', level: 3 },
  geolocation: { can: 'learn where you are', level: 3 },
  topSites: { can: 'see the sites you visit most', level: 3 },
  sessions: { can: 'see recently closed tabs and tabs on your other devices', level: 3, quiet: true },
  userScripts: { can: 'run scripts that are not part of the extension itself', level: 3, quiet: true },
  webRequest: { can: 'watch the requests your browser makes', level: 3, quiet: true },
  webRequestBlocking: { can: 'stop or change the requests your browser makes', level: 3, quiet: true },
  webRequestAuthProvider: { can: 'answer sign-in requests from servers', level: 3, quiet: true },
  declarativeNetRequest: { can: 'block or change requests on every page', level: 2 },
  declarativeNetRequestWithHostAccess: { can: 'change requests on the sites it has access to', level: 2, quiet: true },
  declarativeNetRequestFeedback: { can: 'see which of its request rules were used', level: 2 },
  scripting: { can: 'put its code into pages it has access to', level: 2, quiet: true },
  tabs: { can: 'see the address and title of every open tab', level: 3 },
  webNavigation: { can: 'see each page you go to', level: 3 },
  downloads: { can: 'start and manage downloads', level: 2 },
  'downloads.open': { can: 'open files you have downloaded', level: 3 },
  identity: { can: 'ask you to sign in through the browser', level: 2, quiet: true },
  'identity.email': { can: 'learn your email address', level: 3 },
  browsingData: { can: 'clear your history, cookies and other data', level: 2, quiet: true },
  'system.storage': { can: 'see connected storage devices', level: 2 },
  dns: { can: 'look up website addresses', level: 1, quiet: true },
  search: { can: 'use your default search engine', level: 1, quiet: true },
  readingList: { can: 'read and change your reading list', level: 2 },
  tabGroups: { can: 'see and change your tab groups', level: 1 },
  favicon: { can: 'read the icons of sites you visit', level: 1 },
  notifications: { can: 'show notifications', level: 1 },
  clipboardWrite: { can: 'put text on your clipboard', level: 1 },
  contextualIdentities: { can: 'manage Firefox containers', level: 2 },
  pkcs11: { can: 'manage security modules', level: 3 },
  offscreen: { can: 'run a hidden page of its own', level: 1, quiet: true },
  storage: { can: 'keep its own settings', level: 1, quiet: true },
  unlimitedStorage: { can: 'keep more data on your device', level: 1, quiet: true },
  alarms: { can: 'wake itself up on a timer', level: 1, quiet: true },
  activeTab: { can: 'use the current tab when you click it', level: 1, quiet: true },
  contextMenus: { can: 'add right-click menu items', level: 1, quiet: true },
  menus: { can: 'add right-click menu items', level: 1, quiet: true },
  sidePanel: { can: 'show a side panel', level: 1, quiet: true },
  idle: { can: 'notice when you are away', level: 1, quiet: true },
};

// First use of a browser feature. `needs` is the permission that makes it work.
export const FEATURES = [
  [/^cookies\./, { id: 'cookies', does: 'reads or changes browser cookies', level: 3, needs: ['cookies'] }],
  [/^history\.(search|getVisits|onVisited)/, { id: 'history', does: 'reads your browsing history', level: 3, needs: ['history'] }],
  [/^bookmarks\.(get|search|onCreated)/, { id: 'bookmarks', does: 'reads your bookmarks', level: 2, needs: ['bookmarks'] }],
  [/^topSites\./, { id: 'topSites', does: 'reads the sites you visit most', level: 3, needs: ['topSites'] }],
  [/^sessions\./, { id: 'sessions', does: 'reads recently closed tabs', level: 2, needs: ['sessions'] }],
  [/^debugger\./, { id: 'debugger', does: 'takes control of pages the way developer tools do', level: 3, needs: ['debugger'] }],
  [/^runtime\.(connectNative|sendNativeMessage)/, { id: 'nativeMessaging', does: 'talks to a program on your computer', level: 3, needs: ['nativeMessaging'] }],
  [/^management\./, { id: 'management', does: 'looks at or controls your other extensions', level: 3, needs: ['management'], free: /^management\.(getSelf|uninstallSelf)/ }],
  [/^proxy\./, { id: 'proxy', does: 'changes which server your browsing goes through', level: 3, needs: ['proxy'] }],
  [/^privacy\./, { id: 'privacy', does: 'changes the browser’s privacy settings', level: 3, needs: ['privacy'] }],
  [/^contentSettings\./, { id: 'contentSettings', does: 'changes site settings', level: 3, needs: ['contentSettings'] }],
  [/^tabs\.captureVisibleTab|^tabs\.captureTab/, { id: 'capture', does: 'takes pictures of the page you are viewing', level: 3, needs: [] }],
  [/^(tabCapture|desktopCapture|pageCapture)\./, { id: 'capture', does: 'captures your tabs or screen', level: 3, needs: ['tabCapture', 'desktopCapture', 'pageCapture'] }],
  [/^webRequest\./, { id: 'webRequest', does: 'watches the requests your browser makes', level: 3, needs: ['webRequest'] }],
  [/^webNavigation\./, { id: 'webNavigation', does: 'follows which pages you go to', level: 2, needs: ['webNavigation'] }],
  [/^declarativeNetRequest\.(update|set)/, { id: 'rules', does: 'adds rules, while running, that block or change requests', level: 2, needs: ['declarativeNetRequest', 'declarativeNetRequestWithHostAccess'] }],
  [/^downloads\.(download|open|search)/, { id: 'downloads', does: 'starts, opens or lists downloads', level: 2, needs: ['downloads'] }],
  [/^browsingData\./, { id: 'browsingData', does: 'clears browsing data', level: 2, needs: ['browsingData'] }],
  [/^identity\.(getAuthToken|getProfileUserInfo)/, { id: 'identity', does: 'asks for your browser account details', level: 2, needs: ['identity'] }],
  [/^(scripting\.(executeScript|registerContentScripts)|tabs\.executeScript|contentScripts\.register)/, { id: 'inject', does: 'puts its own code into web pages', level: 2, needs: [] }],
];

export const READS = {
  'page-cookies': { does: 'reads the cookies of a web page', level: 2, site: 2 },
  'password-fields': { does: 'looks for password boxes on a page', level: 1, site: 3 },
  'card-fields': { does: 'looks for payment card boxes on a page', level: 1, site: 3 },
  'request-bodies': { does: 'reads what is sent when you submit forms', level: 3, site: 3 },
  clipboard: { does: 'reads what you have copied', level: 3, site: 3 },
  location: { does: 'asks for your location', level: 2, site: 2 },
  'camera-or-microphone': { does: 'asks for your camera or microphone', level: 2, site: 2 },
  screen: { does: 'asks to record your screen', level: 2, site: 2 },
  'crypto-wallet': { does: 'looks for a cryptocurrency wallet', level: 2, site: 3 },
};

export const LISTENS = {
  typing: { does: 'listens to key presses in the whole page', level: 1, site: 2 },
  forms: { does: 'notices when a form is sent', level: 1, site: 1 },
  paste: { does: 'notices when you paste', level: 1, site: 1 },
};

export const RUNS = {
  'remote-script': { title: 'It loads code from the internet', does: 'loads a script from the internet. That code can change at any time without another update', level: 3 },
  eval: { title: 'It runs text as code', does: 'turns text into running code. The text can come from anywhere, so the update alone does not show what will run', level: 3 },
  'new-function': { title: 'It runs text as code', does: 'turns text into running code. The text can come from anywhere, so the update alone does not show what will run', level: 3 },
  'timer-text': { title: 'It runs text as code', does: 'hands text to a timer, which runs it as code', level: 3 },
  'inline-script': { title: 'It writes scripts into pages', does: 'builds a script from text and adds it to a page', level: 3 },
  'handler-text': { title: 'It runs text as code', does: 'attaches text to a page element so that it runs as code, a known way around normal protections', level: 3 },
  'inject-text': { title: 'It puts text into pages as code', does: 'puts code built from text into web pages', level: 3 },
  'debugger-code': { title: 'It runs code through developer tools', does: 'uses developer-tool powers to run code inside pages', level: 3 },
  'user-script': { title: 'It runs outside scripts', does: 'runs scripts that are not part of the extension', level: 2 },
  'script-from-variable': { title: 'It adds a script whose address is decided while running', does: 'adds a script to a page from an address worked out while running', level: 1 },
};

export const ROLE = {
  background: 'in the background, whenever the browser is open',
  site: 'inside the web pages you visit',
  page: 'in the extension’s own windows',
};

// Well-known measuring and advertising services, so that a report can say what an address is.
const TRACKERS = {
  'google-analytics.com': 'Google Analytics', 'googletagmanager.com': 'Google Tag Manager', 'doubleclick.net': 'Google’s advertising service', 'mixpanel.com': 'Mixpanel', 'amplitude.com': 'Amplitude',
  'segment.io': 'Segment', 'segment.com': 'Segment', 'posthog.com': 'PostHog', 'hotjar.com': 'Hotjar', 'fullstory.com': 'FullStory', 'logrocket.io': 'LogRocket', 'logrocket.com': 'LogRocket', 'heapanalytics.com': 'Heap',
  'clarity.ms': 'Microsoft Clarity', 'matomo.cloud': 'Matomo', 'plausible.io': 'Plausible', 'umami.is': 'Umami', 'sentry.io': 'Sentry', 'bugsnag.com': 'Bugsnag', 'datadoghq.com': 'Datadog', 'nr-data.net': 'New Relic', 'rollbar.com': 'Rollbar',
  'facebook.net': 'Facebook’s tracking service', 'mc.yandex.ru': 'Yandex Metrica', 'appsflyer.com': 'AppsFlyer', 'branch.io': 'Branch', 'intercom.io': 'Intercom', 'statsigapi.net': 'Statsig', 'launchdarkly.com': 'LaunchDarkly',
};
export function trackerName(host) {
  const parts = host.split('.');
  for (let i = 0; i < parts.length - 1; i++) { const name = TRACKERS[parts.slice(i).join('.')]; if (name) return name; }
  return null;
}

// The overview sorts what extensions can do into a few plain groups, widest reach first.
export const REACH = [
  { id: 'every-site', can: 'see and change every website you visit', needs: [] },
  { id: 'control', can: 'take full control of web pages, as developer tools do', needs: ['debugger'] },
  { id: 'cookies', can: 'read cookies, which keep you signed in', needs: ['cookies'] },
  { id: 'visits', can: 'see which pages you go to', needs: ['history', 'tabs', 'webNavigation', 'topSites', 'sessions'] },
  { id: 'requests', can: 'watch or change what your browser asks for', needs: ['webRequest', 'webRequestBlocking', 'declarativeNetRequest', 'declarativeNetRequestWithHostAccess', 'proxy'] },
  { id: 'programs', can: 'talk to programs on your computer', needs: ['nativeMessaging'] },
  { id: 'screen', can: 'take pictures of tabs or your screen', needs: ['desktopCapture', 'tabCapture', 'pageCapture'] },
  { id: 'clipboard', can: 'read what you copy', needs: ['clipboardRead'] },
  { id: 'others', can: 'see and switch off your other extensions', needs: ['management'] },
  { id: 'code', can: 'run code that is not in its own files', needs: ['userScripts'] },
];
