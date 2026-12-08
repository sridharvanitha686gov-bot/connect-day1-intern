/** @type {import('tailwindcss').Config} */
const wisteriaBloom = {
  50: '#F5F4FF',
  100: '#EAE8FF',
  200: '#D3D3FF',
  300: '#D8BFD8',
  400: '#ED80E9',
  500: '#B83AE0',
  600: '#9400D3',
  700: '#7A00AF',
  800: '#5E0088',
  900: '#430063',
  950: '#240038',
};

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        wisteria: wisteriaBloom,
        indigo: wisteriaBloom,
        periwinkle: '#D3D3FF',
        orchid: '#ED80E9',
        thistle: '#D8BFD8',
        vividviolet: '#9400D3',
      },
      fontFamily: {
        sans: [
          '"Century Gothic"',
          'CenturyGothic',
          'AppleGothic',
          '"URW Gothic L"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
