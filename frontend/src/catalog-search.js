const API_BASE = 'http://localhost:3001/api';

export class HardwareCatalogSearch {
  constructor({ onPlaceDevice, onToast }) {
    this.onPlaceDevice = onPlaceDevice;
    this.onToast = onToast;
  }

  init() {
    const input = document.getElementById('inp-catalog-search');
    const btnSearch = document.getElementById('btn-catalog-search');
    const btnWeb = document.getElementById('btn-catalog-web');
    const resultsBox = document.getElementById('catalog-results');
    if (!input || !btnSearch || !resultsBox) return;

    // Botón rápido para configurar API Key si el backend está apagado
    if (btnWeb) {
      btnWeb.textContent = 'IA';
      btnWeb.title = 'Buscar con IA (o clic derecho para configurar API Key de Gemini)';
      btnWeb.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const current = localStorage.getItem('gemini_api_key') || '';
        const key = prompt('Pega tu Google Gemini API Key (se guarda solo en tu navegador):', current);
        if (key !== null) {
          localStorage.setItem('gemini_api_key', key.trim());
          this.onToast(key.trim() ? 'API Key de Gemini guardada' : 'API Key eliminada');
        }
      });
    }

    const runSearch = async (forceAI = false) => {
      const q = input.value.trim();
      if (!q) return;
      resultsBox.innerHTML = `<div class="text-[11px] text-cyan-300 py-2">Consultando ficha técnica con IA...</div>`;

      // 1. Intentar primero vía Backend (:3001)
      try {
        const res = await fetch(`${API_BASE}/catalog/search?q=${encodeURIComponent(q)}&forceWeb=${forceAI}`);
        if (res.ok) {
          const data = await res.json();
          this.renderResults(resultsBox, data.results || [], data.generated, false);
          return;
        }
      } catch {
        // Backend apagado -> intentar llamada directa con Gemini API Key local
      }

      // 2. Llamada directa a Gemini desde el navegador
      let apiKey = localStorage.getItem('gemini_api_key');
      if (!apiKey && forceAI) {
        const entered = prompt('El backend :3001 está apagado. Pega tu Gemini API Key para buscar con IA:');
        if (entered && entered.trim()) {
          apiKey = entered.trim();
          localStorage.setItem('gemini_api_key', apiKey);
        }
      }

      if (apiKey) {
        const aiItem = await this.queryGeminiDirect(q, apiKey);
        if (aiItem) {
          this.renderResults(resultsBox, [], aiItem, true);
          return;
        }
      }

      resultsBox.innerHTML = `
        <div class="bg-slate-900 border border-amber-500/40 rounded-lg p-2.5 text-[11px] text-amber-200 space-y-1.5">
          <div>El servidor <code class="text-cyan-300">:3001</code> está apagado y no hay API Key local configurada.</div>
          <div class="text-slate-400">Pulsa el botón <strong class="text-sky-300">IA</strong> para pegar tu llave gratuita de Google AI Studio.</div>
        </div>`;
    };

    btnSearch.addEventListener('click', () => runSearch(false));
    btnWeb?.addEventListener('click', () => runSearch(true));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch(false);
      }
    });
  }

  async queryGeminiDirect(queryText, apiKey) {
    const prompt = `Devuelve la ficha técnica real del dispositivo doméstico o de red "${queryText}" en JSON puro con esta estructura:
{
  "brand": "Marca",
  "model": "Modelo exacto",
  "category": "modem | deco | echo_hub | echo_dot | smart_switch",
  "source_url": "https://...",
  "specs_json": {
    "wifi_standard": "Estándar inalámbrico",
    "bands": ["2.4 GHz", "5 GHz"],
    "tx_power_dbm": { "2.4": 18, "5": 20 },
    "antennas": "Conectividad y antenas",
    "default_wifi_radius_m": 4.0,
    "protocols": ["Wi-Fi", "Zigbee", "Matter", "Bluetooth"],
    "ethernet_ports": ["Puertos o Inalámbrico"],
    "power_consumption": "Consumo en Watts",
    "summary": "Descripción técnica breve en español."
  }
}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;

      const parsed = JSON.parse(text);
      return {
        id: `ai_${Date.now()}`,
        brand: parsed.brand || 'Dispositivo',
        model: parsed.model || queryText,
        category: parsed.category || 'smart_switch',
        source_url: parsed.source_url || null,
        specs_json: parsed.specs_json || {},
      };
    } catch {
      return null;
    }
  }

  renderResults(container, results, generated, directMode = false) {
    const items = generated ? [generated, ...results.filter((r) => r.id !== generated.id)] : results;
    if (!items.length) {
      container.innerHTML = `<div class="text-[11px] text-slate-500">Sin resultados.</div>`;
      return;
    }

    const badge = directMode
      ? `<div class="text-[10px] text-emerald-300 mb-1">Ficha generada con Gemini IA</div>`
      : '';

    container.innerHTML =
      badge +
      items
        .map((item, idx) => {
          const specs = item.specs_json || {};
          const bandsText = Array.isArray(specs.bands) ? specs.bands.join(' / ') : '2.4 GHz';
          const protocolsText = Array.isArray(specs.protocols) ? specs.protocols.join(', ') : 'Wi-Fi';
          const portsText = Array.isArray(specs.ethernet_ports) ? specs.ethernet_ports.join(', ') : 'Inalámbrico';
          const sourceLink = item.source_url
            ? `<a href="${item.source_url}" target="_blank" rel="noopener" class="text-[10px] text-sky-400 hover:underline">Fuente ↗</a>`
            : '';

          return `
            <div class="bg-slate-900 border border-slate-700/80 hover:border-sky-500/60 rounded-xl p-2.5 space-y-1.5 transition">
              <div class="flex items-start justify-between gap-1.5">
                <div>
                  <div class="text-xs font-semibold text-white">${item.brand} ${item.model}</div>
                  <div class="text-[10px] font-mono text-cyan-300">${specs.wifi_standard || 'Hardware'} • ${bandsText}</div>
                </div>
                ${sourceLink}
              </div>
              <div class="text-[10px] text-slate-400 leading-snug">${specs.summary || ''}</div>
              <div class="text-[10px] font-mono text-slate-300 bg-slate-950/70 rounded p-1.5 space-y-0.5">
                <div>• Protocolos: ${protocolsText}</div>
                <div>• Conectividad: ${portsText}</div>
                ${specs.power_consumption ? `<div>• Consumo: ${specs.power_consumption}</div>` : ''}
              </div>
              <button data-catalog-idx="${idx}" class="btn-place-catalog w-full py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600 border border-sky-500/40 text-[11px] font-semibold text-sky-200 hover:text-white transition">
                + Colocar en el plano
              </button>
            </div>
          `;
        })
        .join('');

    container.querySelectorAll('.btn-place-catalog').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = items[Number(btn.dataset.catalogIdx)];
        if (!chosen) return;
        const specs = chosen.specs_json || {};
        const role = chosen.category || 'smart_switch';
        this.onPlaceDevice({
          catalogId: chosen.id,
          type: role,
          name: `${chosen.brand} ${chosen.model}`,
          wifiNetwork: role === 'modem' ? 'Red Infinitum' : role === 'deco' ? 'Red Mesh Deco' : 'Red Hogar IoT',
          wifiRadius: specs.default_wifi_radius_m ?? 3.5,
          sourceUrl: chosen.source_url || null,
          specsSnapshot: specs,
        });
        this.onToast(`Colocado: ${chosen.brand} ${chosen.model}`);
      });
    });
  }
}
