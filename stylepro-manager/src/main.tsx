// Shop visitors only download the public storefront, never the management app.
if (window.location.pathname.startsWith('/shop/')) void import('./storefront/main')
else void import('./app-main')
