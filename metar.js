/**
 * Meteorological and Airport Database Module for Airbus Performance Calculator
 */

// Top global airports database for lookup and autocomplete
export const airportDatabase = {
  "LFPG": { name: "Paris Charles de Gaulle", city: "Paris", country: "France", elevation: 392, runwayLength: 4215, runwayHeading: 86, qnh: 1015, temp: 18, windDir: 270, windSpeed: 12 },
  "EGLL": { name: "London Heathrow", city: "London", country: "United Kingdom", elevation: 83, runwayLength: 3902, runwayHeading: 91, qnh: 1013, temp: 15, windDir: 240, windSpeed: 14 },
  "EDDF": { name: "Frankfurt Airport", city: "Frankfurt", country: "Germany", elevation: 364, runwayLength: 4000, runwayHeading: 72, qnh: 1016, temp: 17, windDir: 250, windSpeed: 8 },
  "KJFK": { name: "John F. Kennedy International", city: "New York", country: "United States", elevation: 13, runwayLength: 4423, runwayHeading: 130, qnh: 1013, temp: 22, windDir: 180, windSpeed: 10 },
  "KLAX": { name: "Los Angeles International", city: "Los Angeles", country: "United States", elevation: 128, runwayLength: 3939, runwayHeading: 249, qnh: 2992, temp: 20, windDir: 260, windSpeed: 12 },
  "KSFO": { name: "San Francisco International", city: "San Francisco", country: "United States", elevation: 13, runwayLength: 3618, runwayHeading: 284, qnh: 2997, temp: 16, windDir: 290, windSpeed: 18 },
  "OMDB": { name: "Dubai International", city: "Dubai", country: "United Arab Emirates", elevation: 62, runwayLength: 4447, runwayHeading: 120, qnh: 1009, temp: 38, windDir: 110, windSpeed: 9 },
  "RJTT": { name: "Tokyo Haneda", city: "Tokyo", country: "Japan", elevation: 21, runwayLength: 3360, runwayHeading: 157, qnh: 1012, temp: 21, windDir: 160, windSpeed: 11 },
  "WSSS": { name: "Singapore Changi", city: "Singapore", country: "Singapore", elevation: 22, runwayLength: 4000, runwayHeading: 20, qnh: 1008, temp: 31, windDir: 180, windSpeed: 6 },
  "YSSY": { name: "Sydney Kingsford Smith", city: "Sydney", country: "Australia", elevation: 21, runwayLength: 3962, runwayHeading: 165, qnh: 1018, temp: 16, windDir: 190, windSpeed: 15 },
  "LSZH": { name: "Zurich Airport", city: "Zurich", country: "Switzerland", elevation: 1416, runwayLength: 3700, runwayHeading: 161, qnh: 1015, temp: 14, windDir: 140, windSpeed: 5 },
  "LOWW": { name: "Vienna International", city: "Vienna", country: "Austria", elevation: 600, runwayLength: 3500, runwayHeading: 114, qnh: 1014, temp: 16, windDir: 120, windSpeed: 8 },
  "EHAM": { name: "Amsterdam Schiphol", city: "Amsterdam", country: "Netherlands", elevation: -11, runwayLength: 3800, runwayHeading: 183, qnh: 1011, temp: 14, windDir: 210, windSpeed: 16 },
  "LTFM": { name: "Istanbul Airport", city: "Istanbul", country: "Turkey", elevation: 325, runwayLength: 3750, runwayHeading: 350, qnh: 1013, temp: 23, windDir: 360, windSpeed: 12 },
  "LEMD": { name: "Adolfo Suárez Madrid–Barajas", city: "Madrid", country: "Spain", elevation: 1998, runwayLength: 4100, runwayHeading: 144, qnh: 1017, temp: 28, windDir: 220, windSpeed: 6 },
  "VHHH": { name: "Hong Kong International", city: "Hong Kong", country: "China", elevation: 28, runwayLength: 3800, runwayHeading: 73, qnh: 1010, temp: 29, windDir: 90, windSpeed: 10 },
  "KORD": { name: "O'Hare International", city: "Chicago", country: "United States", elevation: 672, runwayLength: 3962, runwayHeading: 92, qnh: 2992, temp: 19, windDir: 80, windSpeed: 8 },
  "FACT": { name: "Cape Town International", city: "Cape Town", country: "South Africa", elevation: 151, runwayLength: 3201, runwayHeading: 19, qnh: 1020, temp: 17, windDir: 180, windSpeed: 14 },
  "SBGR": { name: "Guarulhos International", city: "São Paulo", country: "Brazil", elevation: 2459, runwayLength: 3700, runwayHeading: 95, qnh: 1018, temp: 22, windDir: 120, windSpeed: 7 },
  "NZAA": { name: "Auckland Airport", city: "Auckland", country: "New Zealand", elevation: 23, runwayLength: 3535, runwayHeading: 232, qnh: 1016, temp: 13, windDir: 240, windSpeed: 12 },
  "HECA": { name: "Cairo International", city: "Cairo", country: "Egypt", elevation: 382, runwayLength: 4000, runwayHeading: 50, qnh: 1012, temp: 34, windDir: 40, windSpeed: 10 },
  "ZBAA": { name: "Beijing Capital International", city: "Beijing", country: "China", elevation: 116, runwayLength: 3800, runwayHeading: 178, qnh: 1014, temp: 24, windDir: 190, windSpeed: 8 },
  "VIDP": { name: "Indira Gandhi International", city: "New Delhi", country: "India", elevation: 777, runwayLength: 4430, runwayHeading: 102, qnh: 1005, temp: 36, windDir: 280, windSpeed: 12 },
  "SBGL": { name: "Galeão International", city: "Rio de Janeiro", country: "Brazil", elevation: 28, runwayLength: 4000, runwayHeading: 150, qnh: 1015, temp: 25, windDir: 160, windSpeed: 11 },
  "VOMM": { name: "Chennai International", city: "Chennai", country: "India", elevation: 52, runwayLength: 3658, runwayHeading: 72, qnh: 1008, temp: 33, windDir: 90, windSpeed: 10 }
};

/**
 * Decodes a raw METAR text string.
 * Supports standard formats:
 * EGLL 131230Z 24014KT 9999 BKN020 15/08 Q1013
 * KJFK 131230Z 18010KT 10SM CLR 22/16 A2992
 * @param {string} metarString - Raw METAR text
 * @returns {object} Decoded fields
 */
export function parseMETAR(metarString) {
  const result = {
    icao: "",
    windDir: 0,
    windSpeed: 0,
    temp: 15,
    qnh: 1013,
    raw: metarString
  };
  
  if (!metarString) return result;
  
  const tokens = metarString.trim().split(/\s+/);
  if (tokens.length === 0) return result;
  
  // 1. ICAO (usually first token)
  result.icao = tokens[0].toUpperCase();
  
  tokens.forEach(token => {
    // 2. Wind: e.g. 24014KT, 18010G15KT, VRB05KT, 00000KT
    const windMatch = token.match(/^(\d{3}|VRB)(\d{2,3})(?:G\d{2})?(KT|MPS)$/);
    if (windMatch) {
      const dirStr = windMatch[1];
      const speedStr = windMatch[2];
      const unit = windMatch[3];
      
      result.windDir = dirStr === "VRB" ? 0 : parseInt(dirStr, 10);
      let speed = parseInt(speedStr, 10);
      if (unit === "MPS") {
        speed = Math.round(speed * 1.94384); // Convert m/s to kt
      }
      result.windSpeed = speed;
    }
    
    // 3. Temp/Dewpoint: e.g. 15/08, M03/M07 (M prefix for negative temperatures)
    const tempMatch = token.match(/^(M?\d{2})\/(M?\d{2})$/);
    if (tempMatch) {
      let tStr = tempMatch[1];
      let tVal = parseInt(tStr.replace("M", ""), 10);
      if (tStr.startsWith("M")) tVal = -tVal;
      result.temp = tVal;
    }
    
    // 4. Pressure QNH: e.g. Q1013, A2992
    const qnhMatch = token.match(/^Q(\d{4})$/);
    if (qnhMatch) {
      result.qnh = parseInt(qnhMatch[1], 10);
    }
    
    const altMatch = token.match(/^A(\d{4})$/);
    if (altMatch) {
      const inHgVal = parseInt(altMatch[1], 10) / 100;
      result.qnh = Math.round(inHgVal * 33.8639); // Convert inHg to hPa
    }
  });
  
  return result;
}

/**
 * Generates a mock METAR string if offline or API is down.
 * @param {string} icaoCode - 4-character ICAO code
 * @returns {string} Plausible raw METAR string
 */
export function generateMockMETAR(icaoCode) {
  const icao = icaoCode.toUpperCase();
  const dbEntry = airportDatabase[icao];
  
  const windDir = dbEntry ? dbEntry.windDir : Math.floor(Math.random() * 36) * 10;
  const windSpeed = dbEntry ? dbEntry.windSpeed : Math.floor(Math.random() * 20) + 3;
  const temp = dbEntry ? dbEntry.temp : Math.floor(Math.random() * 30) + 5;
  const dew = Math.max(-5, temp - Math.floor(Math.random() * 8) - 2);
  const qnh = dbEntry ? dbEntry.qnh : Math.floor(Math.random() * 20) + 1005;
  
  // Format elements
  const windStr = String(windDir).padStart(3, '0') + String(windSpeed).padStart(2, '0') + "KT";
  const tempStr = (temp < 0 ? "M" : "") + String(Math.abs(temp)).padStart(2, '0');
  const dewStr = (dew < 0 ? "M" : "") + String(Math.abs(dew)).padStart(2, '0');
  
  const now = new Date();
  const day = String(now.getUTCDate()).padStart(2, '0');
  const hour = String(now.getUTCHours()).padStart(2, '0');
  const min = String(Math.floor(now.getUTCMinutes() / 10) * 10).padStart(2, '0');
  
  const qnhToken = qnh > 2000 ? "A" + String(qnh) : "Q" + String(qnh);
  
  // Decors (clouds/vis)
  const cloudsList = ["FEW030", "SCT025", "BKN020", "CAVOK", "FEW015 BKN080"];
  const clouds = cloudsList[Math.floor(Math.random() * cloudsList.length)];
  
  return `${icao} ${day}${hour}${min}Z ${windStr} 9999 ${clouds} ${tempStr}/${dewStr} ${qnhToken} NOSIG`;
}

/**
 * Tries to fetch live METAR weather from real-world APIs.
 * Falls back to mock data if it fails.
 * @param {string} icao - Airport ICAO code
 * @returns {Promise<object>} Parsed weather data
 */
export async function fetchWeather(icao) {
  const formattedIcao = icao.toUpperCase().trim();
  
  try {
    // We use a public, free, CORS-friendly API to fetch METAR.
    // Metar.noaa.gov or tgftp.nws.noaa.gov is public and has raw METARs
    // To bypass CORS, we query public proxy APIs or try direct NOAA if permitted.
    // A great public direct NOAA endpoint:
    const url = `https://tgftp.nws.noaa.gov/data/observations/metar/stations/${formattedIcao}.TXT`;
    
    // Using standard fetch. We can also try a backup proxy if NOAA returns CORS error.
    const response = await fetch(url);
    if (!response.ok) throw new Error("NOAA response not OK");
    
    const text = await response.text();
    // NOAA returns text file:
    // 2026/06/13 00:20
    // LFPG 130020Z 24009KT 210V280 9999 BKN020 18/12 Q1013
    const lines = text.split("\n");
    const metarLine = lines.find(line => line.includes(formattedIcao));
    
    if (metarLine) {
      return parseMETAR(metarLine.trim());
    }
  } catch (error) {
    console.warn("Could not fetch live weather from NOAA (CORS/offline). Using fallback proxy or simulator engine...", error);
    
    // Try secondary open service
    try {
      const backupUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(`https://tgftp.nws.noaa.gov/data/observations/metar/stations/${formattedIcao}.TXT`)}`;
      const backupResponse = await fetch(backupUrl);
      if (backupResponse.ok) {
        const json = await backupResponse.json();
        const text = json.contents;
        const lines = text.split("\n");
        const metarLine = lines.find(line => line.includes(formattedIcao));
        if (metarLine) {
          return parseMETAR(metarLine.trim());
        }
      }
    } catch (e) {
      console.warn("Secondary proxy also failed. Generating high-fidelity flight simulation weather data.");
    }
  }
  
  // Return generated mock data if network retrieval fails
  const mockRaw = generateMockMETAR(formattedIcao);
  return parseMETAR(mockRaw);
}
