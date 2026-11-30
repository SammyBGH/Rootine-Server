const preview=[
  {name:'Avocado & Neem Night Balm',category:'Moisturiser',size:'50 g',price:52,description:'A rich night balm featuring avocado and neem, designed as a comforting final step in an evening skincare routine.',ingredients:'Avocado oil, neem oil',photo:'rootine-avocado-neem-night-balm.jpg',label:'Evening care',usage:'Warm a small amount between clean fingertips and press gently onto clean, dry skin as the last step of your evening routine. Patch test before first use.'},
  {name:'Lemongrass & Tea Tree Spot Oil',category:'Face care',size:'10 ml',price:35,description:'A concentrated botanical oil blend featuring lemongrass and tea tree for occasional, targeted use.',ingredients:'Lemongrass oil, tea tree oil',photo:'rootine-lemongrass-tea-tree-spot-oil.jpg',label:'Targeted care',usage:'Patch test first. Apply a tiny amount only to the intended area; avoid eyes, lips, and broken or irritated skin. Discontinue if irritation occurs.'},
  {name:'Arnica & Hemp Relief Salve',category:'Body care',size:'50 g',price:48,description:'A balm-textured salve featuring arnica and hemp in a convenient tin for everyday skin care.',ingredients:'Arnica, hemp oil',photo:'rootine-arnica-hemp-relief-salve.jpg',label:'Everyday care',usage:'Warm a small amount between fingertips and smooth onto clean, dry skin. For external use only; avoid eyes and broken or irritated skin. Patch test first.'},
  {name:'Baobab & Green Tea Lotion',category:'Body care',size:'200 ml',price:58,description:'A light daily body lotion featuring baobab and green tea in a simple pump bottle.',ingredients:'Baobab oil, green tea',photo:'rootine-baobab-green-tea-lotion.jpg',label:'Daily moisture',usage:'Massage onto clean skin as needed. Patch test before first use and avoid contact with eyes.'},
  {name:'Moringa & Shea Herbal Soap Bar',category:'Body care',size:'100 g',price:24,description:'A handcrafted-style cleansing bar featuring moringa and shea, wrapped in a simple paper sleeve.',ingredients:'Moringa, shea',photo:'rootine-moringa-shea-herbal-soap.jpg',label:'Small batch',usage:'Lather with water between hands or on a washcloth, then rinse thoroughly. Keep the bar dry between uses.'},
  {name:'Aloe & Cucumber Gel Cleanser',category:'Face care',size:'120 ml',price:38,description:'A fresh-feeling gel cleanser featuring aloe and cucumber for a simple daily face-washing step.',ingredients:'Aloe, cucumber',photo:'rootine-aloe-cucumber-gel-cleanser.jpg',label:'Gentle cleanse',usage:'Apply to damp skin, massage gently, and rinse well with lukewarm water. Avoid direct contact with eyes.'},
  {name:'Matcha & Bentonite Clay Mask',category:'Face care',size:'75 g',price:46,description:'A clay mask featuring matcha and bentonite, made for a slower, occasional care ritual.',ingredients:'Matcha, bentonite clay',photo:'rootine-matcha-bentonite-clay-mask.jpg',label:'Weekly ritual',usage:'Apply a thin layer to clean skin, avoiding the eyes and lips. Rinse before the mask fully dries; use occasionally and patch test first.'},
  {name:'Whipped Shea Butter',category:'Body care',size:'100 g',price:45,description:'A rich, whipped shea butter with a simple texture for everyday body care.',ingredients:'Shea butter',photo:'rootine-whipped-shea-butter.jpg',label:'Rich moisture',usage:'Warm a small amount between palms and smooth over clean skin. Adjust the amount to suit your skin.'},
  {name:'Botanical Glow Oil',category:'Face care',size:'30 ml',price:55,description:'A lightweight-feeling botanical face oil in an amber glass bottle for a considered skincare routine.',ingredients:'Botanical oils',photo:'rootine-botanical-glow-oil.jpg',label:'Daily ritual',usage:'After cleansing and moisturizing, warm two or three drops between palms and gently press onto skin. Patch test before first use.'}
];

export const previewProducts=preview.map(p=>({
  ...p,
  _id:`preview-${p.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`,
  slug:p.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),
  stock:20,
  image:{url:`/images/${p.photo}`,alt:`${p.name} by Rootine`},
  published:true,
  archived:false,
  __preview:true
}));
