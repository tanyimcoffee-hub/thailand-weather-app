// อ้างอิง element ต่าง ๆ
const cityInput = document.getElementById('cityInput');
const searchBtn = document.getElementById('searchBtn');
const resetMapBtn = document.getElementById('resetMapBtn');
const closePanelBtn = document.getElementById('closePanelBtn');
const weatherPanel = document.getElementById('weatherPanel');
const statusMsg = document.getElementById('statusMsg');
const tabsContainer = document.getElementById('tabsContainer');
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
const forecastList = document.getElementById('forecastList');
const rainContainer = document.getElementById('rainContainer');

let weatherChartInstance = null;
let geoJsonLayer = null;
let selectedLayer = null;
let latestMetrics = null; // เก็บข้อมูล UV, ความกดอากาศ, AQI, อุณหภูมิ สำหรับปุ่มนกทั้ง 5 ตัว

const birdButtons = document.querySelectorAll('.bird-mascot[data-metric]');
const birdMetricDetail = document.getElementById('birdMetricDetail');

// แสดงรายละเอียดข้อมูลเมื่อคลิกน้อง Angry Birds แต่ละตัว
function showBirdMetric(metric) {
  if (!latestMetrics) {
    birdMetricDetail.textContent = 'กรุณาคลิกเลือกจังหวัดบนแผนที่ก่อนครับ';
    return;
  }

  birdButtons.forEach((b) => b.classList.toggle('active-bird', b.dataset.metric === metric));

  if (metric === 'temp') {
    birdMetricDetail.innerHTML = `🔴 <strong>อุณหภูมิ:</strong> ${latestMetrics.temp}°C (รู้สึกเหมือน ${latestMetrics.feelsLike}°C)<br/>สูงสุด ${latestMetrics.maxTemp}°C / ต่ำสุด ${latestMetrics.minTemp}°C`;
  } else if (metric === 'uv') {
    birdMetricDetail.innerHTML = `🟡 <strong>แสง UV สูงสุดวันนี้:</strong> ${latestMetrics.uvMax} ${latestMetrics.uvMax >= 8 ? '(สูงมาก ควรทาครีมกันแดด)' : '(ปานกลาง)'}`;
  } else if (metric === 'humidity') {
    birdMetricDetail.innerHTML = `🔵 <strong>ความชื้น:</strong> ${latestMetrics.humidity}% | <strong>ลม:</strong> ${latestMetrics.wind} km/h`;
  } else if (metric === 'pressure') {
    birdMetricDetail.innerHTML = `⚫ <strong>ความกดอากาศ:</strong> ${latestMetrics.pressure} hPa`;
  } else if (metric === 'aqi') {
    birdMetricDetail.innerHTML = `⚪ <strong>คุณภาพอากาศ (AQI):</strong> ${latestMetrics.aqi ?? 'N/A'} | <strong>PM2.5:</strong> ${latestMetrics.pm25 ?? 'N/A'} µg/m³`;
  }
}

birdButtons.forEach((btn) => {
  btn.addEventListener('click', () => showBirdMetric(btn.dataset.metric));
});

// สร้างแผนที่ประเทศไทยด้วย Leaflet.js (พื้นหลังโปร่งใสเข้ากับธีมม่วงอวกาศ)
const map = L.map('thailandMap', {
  zoomControl: true,
  attributionControl: false,
}).setView([13.2, 101.0], 6);

// สไตล์เริ่มต้น, ตอนชี้ (Hover), ตอนถูกเลือก, และตอนจางลง
const defaultStyle = {
  color: 'rgba(255, 255, 255, 0.65)',
  weight: 1.2,
  fillColor: '#7a45cf',
  fillOpacity: 0.45,
};

const hoverStyle = {
  color: '#ffd76a',
  weight: 2.5,
  fillColor: '#ff8ae2',
  fillOpacity: 0.72,
};

const selectedStyle = {
  color: '#ffd76a',
  weight: 3,
  fillColor: '#ffd76a',
  fillOpacity: 0.55,
};

const dimmedStyle = {
  color: 'rgba(255, 255, 255, 0.25)',
  weight: 0.8,
  fillColor: '#3d1a85',
  fillOpacity: 0.2,
};

// โหลดข้อมูลขอบเขตจังหวัดประเทศไทย (GeoJSON)
async function loadThailandMap() {
  try {
    const res = await fetch('https://raw.githubusercontent.com/apisit/thailand.json/master/thailandWithName.json');
    const data = await res.json();

    geoJsonLayer = L.geoJSON(data, {
      style: defaultStyle,
      onEachFeature: (feature, layer) => {
        const provinceName = feature.properties.name || 'จังหวัด';

        // แสดงชื่อจังหวัดเวลาชี้เมาส์
        layer.bindTooltip(provinceName, {
          sticky: true,
          className: 'province-tooltip',
        });

        // Motion สีตอนเอาเมาส์ไปชี้
        layer.on('mouseover', () => {
          if (layer !== selectedLayer) {
            layer.setStyle(hoverStyle);
            layer.bringToFront();
          }
        });

        // คืนค่าสีตอนเอาเมาส์ออก
        layer.on('mouseout', () => {
          if (layer !== selectedLayer) {
            layer.setStyle(selectedLayer ? dimmedStyle : defaultStyle);
          }
        });

        // คลิกจังหวัด -> ซูมเข้าไป + ทำให้จังหวัดอื่นจางลง + เปิดแผงพยากรณ์อากาศด้านข้าง
        layer.on('click', () => {
          selectProvince(layer, provinceName);
        });
      },
    }).addTo(map);

    map.fitBounds(geoJsonLayer.getBounds(), { padding: [16, 16] });
  } catch (err) {
    console.error('โหลดแผนที่ไม่สำเร็จ:', err);
  }
}

// ฟังก์ชันเลือกจังหวัดบนแผนที่
function selectProvince(layer, provinceName) {
  selectedLayer = layer;

  // ทำให้จังหวัดอื่น ๆ จางลง และไฮไลต์จังหวัดที่เลือกให้เด่นที่สุด
  geoJsonLayer.eachLayer((l) => {
    l.setStyle(l === layer ? selectedStyle : dimmedStyle);
  });
  layer.bringToFront();

  // เปิดแผงพยากรณ์อากาศด้านข้างก่อน แล้วค่อยคำนวณขนาดแผนที่และซูมให้อยู่ตรงกลางพอดี
  weatherPanel.classList.remove('hidden');
  const bounds = layer.getBounds();
  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 8, animate: true, duration: 0.7 });
  }, 60);

  // ดึงข้อมูลพยากรณ์อากาศจากพิกัดกลางจังหวัด
  const center = bounds.getCenter();
  fetchWeatherByCoords(center.lat, center.lng, `${provinceName}, Thailand`);
}

// รีเซ็ตกลับไปดูทั้งประเทศไทย
function resetThailandView() {
  selectedLayer = null;
  if (geoJsonLayer) {
    geoJsonLayer.eachLayer((l) => l.setStyle(defaultStyle));
    map.fitBounds(geoJsonLayer.getBounds(), { padding: [16, 16], animate: true });
  }
  weatherPanel.classList.add('hidden');
}

resetMapBtn.addEventListener('click', resetThailandView);
closePanelBtn.addEventListener('click', resetThailandView);

// สลับแท็บในแผงพยากรณ์
tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetTab = btn.dataset.tab;
    tabButtons.forEach((b) => b.classList.remove('active'));
    tabContents.forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${targetTab}`).classList.add('active');
  });
});

function isRainCode(code) {
  return (code >= 51 && code <= 67) || (code >= 80 && code <= 99);
}

function toggleRainAnimation(isRaining) {
  rainContainer.innerHTML = '';
  if (!isRaining) return;
  for (let i = 0; i < 24; i++) {
    const drop = document.createElement('div');
    drop.className = 'raindrop';
    drop.style.left = `${Math.random() * 100}%`;
    drop.style.animationDuration = `${0.6 + Math.random() * 0.6}s`;
    drop.style.animationDelay = `${Math.random() * 1.2}s`;
    rainContainer.appendChild(drop);
  }
}

function getWeatherInfo(code) {
  if (code === 0) return { icon: '☀️', text: 'ท้องฟ้าแจ่มใส' };
  if (code <= 3) return { icon: '⛅', text: 'มีเมฆบางส่วน' };
  if (code <= 48) return { icon: '🌫️', text: 'มีหมอก' };
  if (code <= 67) return { icon: '🌧️', text: 'ฝนตก' };
  if (code <= 77) return { icon: '❄️', text: 'หิมะตก' };
  if (code <= 82) return { icon: '🌦️', text: 'ฝนตกเป็นช่วง ๆ' };
  if (code <= 99) return { icon: '⛈️', text: 'พายุฝนฟ้าคะนอง' };
  return { icon: '🌡️', text: 'ไม่ทราบสภาพอากาศ' };
}

function renderHourlyChart(hourly) {
  const ctx = document.getElementById('weatherChart').getContext('2d');
  const labels = hourly.time.slice(0, 24).map((t) => t.split('T')[1]);
  const temps = hourly.temperature_2m.slice(0, 24);
  const humidities = hourly.relative_humidity_2m.slice(0, 24);
  const rainProbs = hourly.precipitation_probability.slice(0, 24);

  if (weatherChartInstance) weatherChartInstance.destroy();

  weatherChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'อุณหภูมิ (°C)', data: temps, borderColor: '#ffd76a', backgroundColor: 'rgba(255,215,106,0.18)', tension: 0.35, fill: true },
        { label: 'ความชื้น (%)', data: humidities, borderColor: '#86d4ff', tension: 0.35, fill: false },
        { label: 'โอกาสฝน (%)', data: rainProbs, borderColor: '#ff8ae2', borderDash: [5, 5], tension: 0.35, fill: false },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'top', labels: { color: '#fff', font: { size: 11 } } } },
      scales: {
        x: { ticks: { color: '#e4cdf8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.08)' } },
        y: { beginAtZero: true, ticks: { color: '#e4cdf8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.08)' } },
      },
    },
  });
}

// ดึงข้อมูลพยากรณ์อากาศจากพิกัด (Lat, Lon)
async function fetchWeatherByCoords(lat, lon, displayName) {
  weatherPanel.classList.remove('hidden');
  statusMsg.textContent = 'กำลังโหลดข้อมูลอากาศ...';
  tabsContainer.classList.add('hidden');
  tabContents.forEach((c) => c.classList.add('hidden'));

  try {
    // ดึงข้อมูลอากาศ (รวม UV และความกดอากาศ) + คุณภาพอากาศ (AQI & PM2.5) พร้อมกัน
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,surface_pressure&hourly=temperature_2m,relative_humidity_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max&timezone=auto`;
    const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=european_aqi,pm2_5`;

    const [res, aqiRes] = await Promise.all([fetch(weatherUrl), fetch(aqiUrl).catch(() => null)]);
    const data = await res.json();
    const aqiData = aqiRes && aqiRes.ok ? await aqiRes.json() : null;

    const current = data.current;
    const info = getWeatherInfo(current.weather_code);
    const daily = data.daily;

    latestMetrics = {
      temp: Math.round(current.temperature_2m),
      feelsLike: Math.round(current.apparent_temperature),
      maxTemp: Math.round(daily.temperature_2m_max[0]),
      minTemp: Math.round(daily.temperature_2m_min[0]),
      humidity: current.relative_humidity_2m,
      wind: current.wind_speed_10m,
      uvMax: daily.uv_index_max ? daily.uv_index_max[0] : '-',
      pressure: current.surface_pressure ?? '-',
      aqi: aqiData && aqiData.current ? aqiData.current.european_aqi : null,
      pm25: aqiData && aqiData.current ? aqiData.current.pm2_5 : null,
    };
    showBirdMetric('temp');

    document.getElementById('cityName').textContent = displayName;
    document.getElementById('weatherIcon').textContent = info.icon;
    document.getElementById('temperature').textContent = `${Math.round(current.temperature_2m)}°C`;
    document.getElementById('weatherDesc').textContent = info.text;
    document.getElementById('humidity').textContent = `${current.relative_humidity_2m}%`;
    document.getElementById('windSpeed').textContent = `${current.wind_speed_10m} km/h`;
    document.getElementById('feelsLike').textContent = `${Math.round(current.apparent_temperature)}°C`;
    document.getElementById('sunrise').textContent = daily.sunrise[0].split('T')[1];
    document.getElementById('sunset').textContent = daily.sunset[0].split('T')[1];

    toggleRainAnimation(isRainCode(current.weather_code));
    renderHourlyChart(data.hourly);

    forecastList.innerHTML = '';
    for (let i = 0; i < daily.time.length; i++) {
      const code = daily.weather_code[i];
      const dayInfo = getWeatherInfo(code);
      const item = document.createElement('div');
      item.className = isRainCode(code) ? 'forecast-item rainy-day' : 'forecast-item';
      item.innerHTML = `
        <span>${daily.time[i]}</span>
        <span>${dayInfo.icon} ${dayInfo.text}</span>
        <span><strong>${Math.round(daily.temperature_2m_max[i])}°</strong> / ${Math.round(daily.temperature_2m_min[i])}°C</span>
      `;
      forecastList.appendChild(item);
    }

    tabsContainer.classList.remove('hidden');
    tabContents.forEach((c) => c.classList.remove('hidden'));
    statusMsg.textContent = '';
  } catch (err) {
    console.error(err);
    statusMsg.textContent = 'เกิดข้อผิดพลาดในการเชื่อมต่อ API';
  }
}

// ค้นหาจากช่องค้นหา (เผื่อพิมพ์ชื่อเมืองเอง)
async function searchByCity(city) {
  weatherPanel.classList.remove('hidden');
  statusMsg.textContent = 'กำลังค้นหา...';
  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
    const data = await res.json();
    if (!data.results || data.results.length === 0) {
      statusMsg.textContent = `ไม่พบเมือง "${city}"`;
      return;
    }
    const p = data.results[0];
    map.setView([p.latitude, p.longitude], 8, { animate: true });
    fetchWeatherByCoords(p.latitude, p.longitude, `${p.name}, ${p.country || ''}`);
  } catch (err) {
    statusMsg.textContent = 'ค้นหาไม่สำเร็จ';
  }
}

searchBtn.addEventListener('click', () => {
  const c = cityInput.value.trim();
  if (c) searchByCity(c);
});
cityInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    const c = cityInput.value.trim();
    if (c) searchByCity(c);
  }
});

// เริ่มโหลดแผนที่ประเทศไทย
loadThailandMap();
