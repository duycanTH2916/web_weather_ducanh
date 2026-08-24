function processReport(cityName, rows) {
  if (!rows || rows.length === 0) {
    return { message: 'NO_DATA_FOUND' };
  }

  const totalRecords = rows.length;
  const sumTemp = rows.reduce((acc, curr) => acc + Number(curr.temp), 0);
  const sumHumidity = rows.reduce((acc, curr) => acc + Number(curr.humidity), 0);

  const avgTemp = (sumTemp / totalRecords).toFixed(1);
  const avgHumidity = (sumHumidity / totalRecords).toFixed(1);

  let assessment = "";
  if (avgTemp > 30) {
    assessment = "Khu vực có xu hướng nắng nóng, nhiệt độ trung bình cao.";
  } else if (avgHumidity > 80) {
    assessment = "Khu vực độ ẩm cao, khả năng mưa nhiều trong thời gian qua.";
  } else {
    assessment = "Điều kiện thời tiết ổn định, chỉ số trung bình đạt mức lý tưởng.";
  }

  return {
    city: cityName,
    totalRecords,
    avgTemp: `${avgTemp}°C`,
    avgHumidity: `${avgHumidity}%`,
    assessment
  };
}

module.exports = { processReport };