Add off-market properties to listings.json as an array. Example row:
{"id":"om-1","city":"Brampton","neighbourhood":"Fletcher's Meadow","address":"1 Example St","hideAddress":true,"propertyType":"Detached","beds":"4","baths":3,"price":1250000,"priceNote":"","sqft":"2,000-2,500 sqft","description":"Short private description","photoUrls":["https://..."]}
With hideAddress true, the street address stays hidden until the visitor has registered through the VIP form on this device. This is a display rule only: if the address must stay truly private, leave the "address" field out of the file.
