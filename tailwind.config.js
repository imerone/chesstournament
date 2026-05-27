/** @type {import('tailwindcss').Config} */
export default {
    content: ['./src/**/*.{ts,tsx}'],
    theme: {
        extend: {
            colors: {
                bg: '#0A0A0F',
                surface: '#141420',
                purple: '#7C3AED',
                green: '#10B981',
                red: '#EF4444',
                gold: '#F59E0B',
            },
            fontFamily: {
                head: ['Syne', 'sans-serif'],
                body: ['DM Sans', 'sans-serif'],
            },
        },
    },
    plugins: [],
}
