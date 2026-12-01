const fs = require('fs');
const path = require('path');
const { loadApp, requireApp, createFakeApi, readIndexHtml, APP_PATH } = require('./setup/loadApp');

const CSS_PATH = path.join(path.dirname(APP_PATH), 'style.css');
const STORAGE_KEY = 'ops-theme';

function click(document, id) {
  document.getElementById(id).dispatchEvent(new window.Event('click', { bubbles: true }));
}

function theme(document) {
  return document.documentElement.getAttribute('data-theme');
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
  delete window.matchMedia;
});

describe('AC-1: theme toggle in the header', () => {
  test('there is a #theme-toggle button in the header', async () => {
    const { document } = await loadApp();
    const button = document.getElementById('theme-toggle');
    expect(button).not.toBeNull();
    expect(button.tagName).toBe('BUTTON');
    expect(document.getElementById('app-header').contains(button)).toBe(true);
  });

  test('clicking switches dark to light and back', async () => {
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    click(document, 'theme-toggle');
    expect(theme(document)).toBe('light');
    click(document, 'theme-toggle');
    expect(theme(document)).toBe('dark');
  });

  test('the label names the theme you get when you click', async () => {
    const { document } = await loadApp();
    const button = document.getElementById('theme-toggle');
    expect(button.textContent).toMatch(/light/i);
    click(document, 'theme-toggle');
    expect(button.textContent).toMatch(/dark/i);
  });

  test('the button has no aria-pressed, which would contradict its action label', async () => {
    const { document } = await loadApp();
    const button = document.getElementById('theme-toggle');
    expect(button.hasAttribute('aria-pressed')).toBe(false);
    click(document, 'theme-toggle');
    expect(button.hasAttribute('aria-pressed')).toBe(false);
  });

  test('the dashboard still loads its data when the toggle is missing from the page', async () => {
    const body = readIndexHtml().match(/<body>([\s\S]*)<\/body>/)[1];
    document.body.innerHTML = body
      .replace(/<script[^>]*><\/script>/g, '')
      .replace(/<button id="theme-toggle"[^>]*>[^<]*<\/button>/, '');
    expect(document.getElementById('theme-toggle')).toBeNull();
    const api = createFakeApi();
    const app = requireApp().initApp(document, api.fetchImpl);
    await app.ready;
    expect(document.querySelector('#kpi-orders .kpi-value').textContent).toBe('624');
    expect(theme(document)).toBe('dark');
  });
});

describe('AC-2: data-theme and CSS variables, no colour in JavaScript', () => {
  test('the theme lives in a data-theme attribute on <html>', async () => {
    const { document } = await loadApp();
    expect(['light', 'dark']).toContain(theme(document));
  });

  test('toggling does not redraw the charts', async () => {
    const { document } = await loadApp();
    const chartNodes = () => Array.from(document.querySelectorAll('#chart-on-time > *, #chart-tickets > *'));
    const before = chartNodes();
    expect(before.length).toBeGreaterThan(0);
    click(document, 'theme-toggle');
    const after = chartNodes();
    expect(after.length).toBe(before.length);
    after.forEach((node, i) => expect(node).toBe(before[i]));
  });

  test('chart elements carry no inline colour', async () => {
    const { document } = await loadApp();
    const marks = document.querySelectorAll('#chart-on-time *, #chart-tickets *');
    expect(marks.length).toBeGreaterThan(0);
    marks.forEach((el) => {
      expect(el.hasAttribute('fill')).toBe(false);
      expect(el.hasAttribute('style')).toBe(false);
    });
  });

  test('app.js contains no colour values', () => {
    const source = fs.readFileSync(APP_PATH, 'utf8');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\brgba?\(|\bhsla?\(/);
  });

  test('style.css defines a dark theme and uses raw colours only in the theme blocks', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\[data-theme="light"\]\s*\{/);
    expect(css).toMatch(/:root:not\(\[data-theme="light"\]\)\s*\{/);
    const rules = css.match(/[^{}]+\{[^{}]*\}/g) || [];
    const outside = rules.filter((rule) => !/data-theme|:root/.test(rule.split('{')[0]));
    expect(outside.length).toBeGreaterThan(0);
    outside.forEach((rule) => {
      const body = rule.slice(rule.indexOf('{'));
      expect({ rule: rule.trim(), hasColour: /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(body) })
        .toEqual({ rule: rule.trim(), hasColour: false });
    });
  });

  // jsdom does not apply the stylesheet, so check the cascade by hand: for each state of
  // <html>, exactly one block of theme variables must match it, and it must be the right one.
  test.each([
    ['light', 'light'],
    ['dark', 'dark'],
    [null, 'dark'],
    ['purple', 'dark']
  ])('with data-theme=%s on <html>, only the %s variables apply', (attr, expected) => {
    const css = fs.readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = (css.match(/[^{}]+\{[^{}]*\}/g) || [])
      .map((rule) => ({ selector: rule.split('{')[0].trim(), body: rule.slice(rule.indexOf('{')) }))
      .filter((block) => /--bg:/.test(block.body));
    expect(blocks.length).toBe(2);

    const html = document.documentElement;
    if (attr === null) {
      html.removeAttribute('data-theme');
    } else {
      html.setAttribute('data-theme', attr);
    }
    const matching = blocks.filter((block) => html.matches(block.selector));
    expect(matching).toHaveLength(1);
    expect(matching[0].body).toMatch(new RegExp('color-scheme:\\s*' + expected + '\\b'));
  });

  test('chart bars and labels are coloured through variables', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8');
    ['.chart-svg .bar', '.chart-svg .bar.warn', '.chart-svg .bar-label', '.chart-svg .bar-value'].forEach((selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rule = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'));
      expect(rule).not.toBeNull();
      expect(rule[1]).toMatch(/fill:\s*var\(--/);
    });
  });
});

describe('AC-3: the choice is persisted in localStorage', () => {
  test('clicking stores the new theme', async () => {
    const { document } = await loadApp();
    click(document, 'theme-toggle');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
    click(document, 'theme-toggle');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  test('a stored theme is restored on load', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'light');
    const { document } = await loadApp();
    expect(theme(document)).toBe('light');
    expect(document.getElementById('theme-toggle').textContent).toMatch(/dark/i);
  });

  test('the pre-paint script in index.html uses the same storage key as app.js', () => {
    const appKey = fs.readFileSync(APP_PATH, 'utf8').match(/THEME_STORAGE_KEY = '([^']+)'/)[1];
    expect(appKey).toBe(STORAGE_KEY);
    const headScript = readIndexHtml().match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/)[1];
    expect(headScript).toContain("localStorage.getItem('" + appKey + "')");
  });

  test('the toggle still works when localStorage is unavailable', async () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    click(document, 'theme-toggle');
    expect(theme(document)).toBe('light');
  });
});

describe('AC-4: dark by default, whatever the OS says', () => {
  test('with nothing stored the page loads dark', async () => {
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    expect(document.getElementById('theme-toggle').textContent).toMatch(/light/i);
  });

  test('an OS preference for light is ignored', async () => {
    window.matchMedia = jest.fn((query) => ({
      matches: /light/.test(query),
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {}
    }));
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
    expect(window.matchMedia).not.toHaveBeenCalled();
  });

  test('an unknown stored value falls back to dark', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'purple');
    const { document } = await loadApp();
    expect(theme(document)).toBe('dark');
  });
});

describe('theme helpers', () => {
  test('nextTheme flips between light and dark', () => {
    const { nextTheme } = requireApp();
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
  });

  test('resolveTheme keeps a valid stored value and defaults to dark', () => {
    const { resolveTheme } = requireApp();
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme(null)).toBe('dark');
    expect(resolveTheme(undefined)).toBe('dark');
    expect(resolveTheme('purple')).toBe('dark');
  });
});
