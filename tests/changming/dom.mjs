/* 用 happy-dom 打开本机小服务器上的一页：按顺序取脚本、在这一页自己的环境里跑 */
import { createRequire } from 'node:module';
export function opener(modules, BASE, backend, pageErrors) {
  const { Window } = createRequire(modules + '/x.js')('happy-dom');
  return async function open(url, storage, setup) {
    const w = new Window({ url: BASE + url, width: 1280, height: 800, settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
    let shut = false;
    w.addEventListener('error', e => pageErrors.push(url + ' ' + (e.error && e.error.stack || e.message)));
    w.addEventListener('unhandledrejection', e => pageErrors.push(url + ' rej ' + (e.reason && e.reason.stack || e.reason)));
    w.console.error = (...a) => { if (!shut) pageErrors.push(url + ' console.error ' + a.map(x => x && x.stack || String(x)).join(' ')); };
    w.__backend = backend; w.CM = { reload() { w.__reloads = (w.__reloads || 0) + 1; } };
    const st = globalThis.setTimeout, si = globalThis.setInterval;
    w.setTimeout = (f, ms, ...x) => st(() => { if (shut) return; try { f(...x); } catch (e) { pageErrors.push(url + ' ' + e.stack); } }, [1500, 4000, 10000].includes(ms) ? ms / 25 : ms);
    w.setInterval = (f, ms) => { const t = si(() => shut ? clearInterval(t) : f(), ms); return t; }; w.clearTimeout = t => clearTimeout(t); w.clearInterval = t => clearInterval(t);
    w.requestAnimationFrame = f => w.setTimeout(() => f(performance.now()), 16); w.cancelAnimationFrame = w.clearTimeout;
    w.HTMLElement.prototype.scrollIntoView = function () {};
    const get = async p => { const r = await fetch(new URL(p, BASE + url)); return r.ok ? r.text() : null; };
    if (setup) setup(w);
    for (const [k, v] of Object.entries(storage || {})) w.localStorage.setItem(k, v);
    const html = await get('./'), srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
    w.document.head.innerHTML = html.match(/<head>([\s\S]*)<\/head>/)[1].replace(/<link[^>]*>/g, ''); w.document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script /g, '<script type="x/none" ').replace(/<noscript>[\s\S]*?<\/noscript>/, '');
    let state = 'loading'; Object.defineProperty(w.document, 'readyState', { configurable: true, get: () => state });
    for (const s of srcs) { const t = await get(s); if (t == null) { pageErrors.push('取不到 ' + s); continue; } try { w.eval(t + '\n//# sourceURL=' + s); } catch (e) { pageErrors.push(s + ' ' + e.stack); } }
    state = 'interactive'; w.document.dispatchEvent(new w.Event('DOMContentLoaded')); state = 'complete'; w.dispatchEvent(new w.Event('load'));
    const close = () => { shut = true; w.__shut = true; }; w.close = close;
    return w;
  };
}
