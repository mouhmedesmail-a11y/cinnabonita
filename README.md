# Cinnabonita

Static bilingual (Arabic default, English) cinnamon rolls shop.

## Run
Serve over HTTP: `python -m http.server 8080` then open http://localhost:8080.

## Edit products
Edit `data/products.json`: products array, sizes array, categories via product.category.
Cart persists in localStorage; cart lines keyed by product id + size.
WhatsApp checkout builds message in current language using settings.whatsappNumber.
