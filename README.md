# Cinnabonita

Static bilingual (Arabic default, English) cinnamon rolls shop.

## Run
Serve over HTTP: `python -m http.server 8080` then open http://localhost:8080.

## Edit products
Edit `data/products.json`: products array, sizes array, categories via product.category.
The cart persists in localStorage. Cart lines are grouped by product, size, and add-ons.
WhatsApp checkout builds message in current language using settings.whatsappNumber.
Opening hours use Cairo time.

## Publish

Once the public URL is available, add `og:url` to the head of `index.html` and set `og:image` to the absolute public URL of `assets/images/logo-share.jpg`. Check the resulting link preview after deployment.

The catalogue uses optimized WebP illustrations generated with ImageGen. Replace the image paths in `data/products.json` when actual product photography is available, and remove the illustration notice once all product images are replaced.
