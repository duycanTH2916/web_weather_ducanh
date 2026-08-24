const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const cron = require('node-cron');
const axios = require('axios');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Cấu hình kết nối PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Khởi tạo bảng dữ liệu nếu chưa tồn tại
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS weather_logs (
        id SERIAL PRIMARY KEY,
        city VARCHAR(100) NOT NULL,
        temp NUMERIC NOT NULL,
        humidity NUMERIC NOT NULL,
        description TEXT,
        wind_speed NUMERIC,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('[DATABASE] Kết nối và khởi tạo bảng weather_logs thành công.');
  } catch (err) {
    console.error('[DATABASE_ERROR] Lỗi khởi tạo bảng:', err.message);
  }
}
initDB();

// API: Lưu bản ghi thời tiết khi người dùng tra cứu
app.post('/api/weather', async (req, res) => {
  const { city, temp, humidity, description, wind_speed } = req.body;

  if (!city) {
    return res.status(400).json({ error: 'Tên thành phố không được để trống' });
  }

  try {
    const query = `
      INSERT INTO weather_logs (city, temp, humidity, description, wind_speed)
      VALUES ($1, $2, $3, $4, $5) RETURNING *;
    `;
    const values = [city.trim(), temp, humidity, description, wind_speed];
    const result = await pool.query(query, values);
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('[API_WEATHER_ERR]', err.message);
    res.status(500).json({ error: 'Lỗi khi lưu dữ liệu thời tiết' });
  }
});

// API: Lấy dữ liệu và tính toán báo cáo tổng hợp lịch sử
app.get('/api/report', async (req, res) => {
  const { city } = req.query;

  if (!city) {
    return res.status(400).json({ error: 'Vui lòng cung cấp tên thành phố' });
  }

  try {
    // Truy vấn không phân biệt hoa thường và loại bỏ khoảng trắng thừa
    const query = `
      SELECT * FROM weather_logs 
      WHERE LOWER(TRIM(city)) = LOWER(TRIM($1)) 
      ORDER BY created_at DESC 
      LIMIT 30;
    `;
    const { rows } = await pool.query(query, [city]);

    if (!rows.length) {
      return res.status(404).json({ message: 'NO_DATA_FOUND' });
    }

    const avgTemp = (rows.reduce((acc, curr) => acc + Number(curr.temp), 0) / rows.length).toFixed(1);
    const maxTemp = Math.max(...rows.map(d => Number(d.temp)));
    const minTemp = Math.min(...rows.map(d => Number(d.temp)));
    const avgHumidity = (rows.reduce((acc, curr) => acc + Number(curr.humidity), 0) / rows.length).toFixed(0);

    // Đánh giá tổng quan theo chuẩn kỹ thuật khí hậu
    let statusAssessment = "Điều kiện thời tiết ổn định và đạt mức trung bình.";
    if (avgTemp > 35) {
      statusAssessment = "CẢNH BÁO: Nhiệt độ trung bình ở mức cao, nguy cơ nắng nóng kéo dài.";
    } else if (avgHumidity > 85) {
      statusAssessment = "CẢNH BÁO: Độ ẩm không khí cao, có khả năng xuất hiện mưa nhiều.";
    } else if (avgTemp < 15) {
      statusAssessment = "CẢNH BÁO: Thời tiết duy trì ở mức nhiệt thấp.";
    }

    res.json({
      city: rows[0].city, // Lấy tên chuẩn từ DB
      totalRecords: rows.length,
      avgTemp: `${avgTemp}°C`,
      tempRange: `${minTemp}°C đến ${maxTemp}°C`,
      avgHumidity: `${avgHumidity}%`,
      assessment: statusAssessment,
      logs: rows
    });
  } catch (err) {
    console.error('[API_REPORT_ERR]', err.message);
    res.status(500).json({ error: 'Lỗi khi xuất báo cáo dữ liệu' });
  }
});

// CRON JOB: Tự động chạy lúc 08:00 sáng mỗi ngày để cập nhật thời tiết các thành phố mặc định
const DEFAULT_CITIES = ['Hanoi', 'Ho Chi Minh', 'Da Nang', 'Tokyo'];
cron.schedule('0 8 * * *', async () => {
  console.log('[CRON_JOB] Khởi chạy cập nhật dữ liệu thời tiết tự động...');
  const apiKey = process.env.WEATHER_API_KEY;
  if (!apiKey) {
    console.error('[CRON_JOB_ERR] Thiếu WEATHER_API_KEY trong file cấu hình .env');
    return;
  }

  for (const city of DEFAULT_CITIES) {
    try {
      const res = await axios.get(`https://api.openweathermap.org/data/2.5/weather?q=${city}&units=metric&appid=${apiKey}`);
      const data = res.data;

      await pool.query(`
        INSERT INTO weather_logs (city, temp, humidity, description, wind_speed)
        VALUES ($1, $2, $3, $4, $5)
      `, [data.name, data.main.temp, data.main.humidity, data.weather[0].description, data.wind.speed]);

      console.log(`[CRON_JOB] Đã lưu dữ liệu thời tiết cho: ${data.name}`);
    } catch (err) {
      console.error(`[CRON_JOB_ERR] Lỗi cập nhật dữ liệu cho ${city}:`, err.message);
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`[SERVER] Hệ thống đang chạy trên cổng ${PORT}`));