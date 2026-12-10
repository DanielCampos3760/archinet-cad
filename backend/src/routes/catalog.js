import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

function extractJsonObject(text) {
  if (!text) return null;
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

router.get('/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ results: [] });

  try {
    const cached = await pool.query(
      `SELECT * FROM hardware_catalog
       WHERE LOWER(brand || ' ' || model) LIKE $1
         AND brand <> 'Equipo'
       ORDER BY id DESC
       LIMIT 5`,
      [`%${q.toLowerCase()}%`]
    );

    if (cached.rows.length > 0 && req.query.forceWeb !== 'true') {
      return res.json({ results: cached.rows });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Falta GEMINI_API_KEY en el servidor' });
    }

    const prompt = `Eres un especialista en redes domésticas y smart home. Busca las especificaciones técnicas REALES del producto: "${q}".
Si el usuario busca "philips hue hub", corresponde al "Philips Hue Bridge" (hub Zigbee para focos Hue).
Responde ÚNICAMENTE con un JSON válido (sin markdown ni texto extra) usando exactamente estas claves:
{
  "brand": "Ej. Philips Hue",
  "model": "Ej. Hue Bridge (V2)",
  "category": "modem | deco | echo_hub | echo_dot | smart_switch",
  "source_url": "https://www.philips-hue.com/",
  "specs_json": {
    "wifi_standard": "Ej. Zigbee 3.0 + Fast Ethernet (sin Wi-Fi propio) o Wi-Fi 6 AX3000",
    "bands": ["2.4 GHz", "Zigbee 2.4 GHz"],
    "tx_power_dbm": { "2.4": 18, "5": 0 },
    "antennas": "Descripción real de antenas / conectividad",
    "default_wifi_radius_m": 4.5,
    "protocols": ["Zigbee 3.0", "Matter", "HomeKit", "Alexa", "Google Home"],
    "ethernet_ports": ["1x RJ45 10/100 Mbps"],
    "power_consumption": "Ej. 3 W máx (5V DC)",
    "summary": "Resumen técnico claro en español de qué hace y cómo se conecta."
  }
}

Reglas para "category":
- "modem": módems, ONT, routers ISP.
- "deco": nodos mesh, access points, repetidores Wi-Fi.
- "echo_hub": hubs / pantallas centrales de domótica (Echo Hub, Hue Bridge, SmartThings Hub).
- "echo_dot": bocinas inteligentes y asistentes (Echo Pop, Echo Dot).
- "smart_switch": focos, enchufes, apagadores, relevadores, controles IR (Cuby, Tapo).`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(endpoint, {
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
    });

    const geminiData = await geminiRes.json();
    const rawText =
      geminiData?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    const parsed = extractJsonObject(rawText);

    if (!parsed || !parsed.model || !parsed.specs_json) {
      return res.json({
        results: cached.rows,
        generated: {
          id: `tmp_${Date.now()}`,
          brand: 'Consulta IA',
          model: q,
          category: 'smart_switch',
          source_url: null,
          specs_json: {
            wifi_standard: 'Revisar ficha del fabricante',
            bands: ['2.4 GHz'],
            protocols: ['Wi-Fi / Smart Home'],
            ethernet_ports: ['N/D'],
            summary: 'La IA no devolvió un JSON estructurado completo; intenta buscar el modelo exacto (ej. "Philips Hue Bridge").',
          },
        },
      });
    }

    const insert = await pool.query(
      `INSERT INTO hardware_catalog (brand, model, category, source_url, specs_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING *`,
      [
        parsed.brand,
        parsed.model,
        parsed.category || 'smart_switch',
        parsed.source_url || null,
        JSON.stringify(parsed.specs_json),
      ]
    );

    res.json({ results: cached.rows, generated: insert.rows[0] });
  } catch (err) {
    console.error('Error en búsqueda con IA:', err);
    res.status(500).json({ error: 'Error consultando IA' });
  }
});

export default router;
