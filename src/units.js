export const unitDefinitions = {
  length: {
    label: "Длина",
    icon: "📏",
    base: "meter",
    units: {
      meter: { label: "Метр", factor: 1 },
      kilometer: { label: "Километр", factor: 1000 },
      centimeter: { label: "Сантиметр", factor: 0.01 },
      millimeter: { label: "Миллиметр", factor: 0.001 },
      mile: { label: "Миля", factor: 1609.344 },
      yard: { label: "Ярд", factor: 0.9144 },
      foot: { label: "Фут", factor: 0.3048 },
      inch: { label: "Дюйм", factor: 0.0254 }
    }
  },
  weight: {
    label: "Вес",
    icon: "⚖️",
    base: "kilogram",
    units: {
      kilogram: { label: "Килограмм", factor: 1 },
      gram: { label: "Грамм", factor: 0.001 },
      milligram: { label: "Миллиграмм", factor: 0.000001 },
      pound: { label: "Фунт", factor: 0.45359237 },
      ounce: { label: "Унция", factor: 0.028349523125 },
      ton: { label: "Тонна", factor: 1000 }
    }
  },
  temperature: {
    label: "Температура",
    icon: "🌡️",
    base: "celsius",
    units: {
      celsius: { label: "°C" },
      fahrenheit: { label: "°F" },
      kelvin: { label: "K" }
    }
  },
  area: {
    label: "Площадь",
    icon: "◻️",
    base: "square_meter",
    units: {
      square_meter: { label: "м²", factor: 1 },
      square_kilometer: { label: "км²", factor: 1_000_000 },
      hectare: { label: "Гектар", factor: 10_000 },
      acre: { label: "Акр", factor: 4046.8564224 },
      square_foot: { label: "фт²", factor: 0.09290304 }
    }
  },
  volume: {
    label: "Объём",
    icon: "🧪",
    base: "liter",
    units: {
      liter: { label: "Литр", factor: 1 },
      milliliter: { label: "Миллилитр", factor: 0.001 },
      cubic_meter: { label: "м³", factor: 1000 },
      gallon_us: { label: "Галлон США", factor: 3.785411784 },
      pint_us: { label: "Пинта США", factor: 0.473176473 }
    }
  },
  speed: {
    label: "Скорость",
    icon: "🚗",
    base: "meter_per_second",
    units: {
      meter_per_second: { label: "м/с", factor: 1 },
      kilometer_per_hour: { label: "км/ч", factor: 0.2777777778 },
      mile_per_hour: { label: "mph", factor: 0.44704 },
      knot: { label: "Узел", factor: 0.5144444444 }
    }
  },
  pressure: {
    label: "Давление",
    icon: "🧭",
    base: "pascal",
    units: {
      pascal: { label: "Па", factor: 1 },
      kilopascal: { label: "кПа", factor: 1000 },
      bar: { label: "бар", factor: 100000 },
      atmosphere: { label: "атм", factor: 101325 },
      psi: { label: "psi", factor: 6894.757293 }
    }
  },
  energy: {
    label: "Энергия",
    icon: "⚡",
    base: "joule",
    units: {
      joule: { label: "Дж", factor: 1 },
      kilojoule: { label: "кДж", factor: 1000 },
      calorie: { label: "кал", factor: 4.184 },
      kilocalorie: { label: "ккал", factor: 4184 },
      watt_hour: { label: "Вт⋅ч", factor: 3600 },
      kilowatt_hour: { label: "кВт⋅ч", factor: 3_600_000 }
    }
  }
};

export function convertTemperature(value, from, to) {
  let celsius;
  if (from === "celsius") celsius = value;
  if (from === "fahrenheit") celsius = ((value - 32) * 5) / 9;
  if (from === "kelvin") celsius = value - 273.15;

  if (to === "celsius") return celsius;
  if (to === "fahrenheit") return (celsius * 9) / 5 + 32;
  return celsius + 273.15;
}

export function convertUnitValue(categoryKey, value, from, to) {
  const category = unitDefinitions[categoryKey];
  if (!category) throw new Error("Неизвестная категория единиц");
  if (!Number.isFinite(value)) throw new Error("Введите корректное значение");
  if (categoryKey !== "temperature" && value < 0) {
    throw new Error("Для этой категории значение не должно быть отрицательным");
  }
  if (categoryKey === "temperature") return convertTemperature(value, from, to);

  return (value * category.units[from].factor) / category.units[to].factor;
}
