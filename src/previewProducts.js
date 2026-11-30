const preview=[
  {name:'Dewdrop Face Oil',category:'Face care',size:'30 ml',price:28,description:'Rosehip, jojoba, and squalane. A simple botanical blend for your everyday ritual.',ingredients:'Rosehip, jojoba, squalane',photo:'dewdrop-face-oil.jpg',label:'Bestseller'},
  {name:'Honey & Oat Cleanser',category:'Face care',size:'120 ml',price:22,description:'A gentle-feeling daily cleanse with colloidal oats and honey.',ingredients:'Colloidal oats, honey',photo:'honey-oat-cleanser.jpg',label:'Gentle daily care'},
  {name:'Cloud Cream',category:'Moisturiser',size:'50 g',price:32,description:'A comforting daily cream made with shea butter, aloe, and calendula.',ingredients:'Shea butter, aloe, calendula',photo:'cloud-cream.jpg',label:'Small batch'},
  {name:'Soft Focus Lip Balm',category:'Body care',size:'15 g',price:14,description:'Everyday lip care with cocoa butter, beeswax, and vanilla.',ingredients:'Cocoa butter, beeswax, vanilla',photo:'soft-focus-lip-balm.jpg',label:'Everyday care'}
];

export const previewProducts=preview.map(p=>({
  ...p,
  _id:`preview-${p.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`,
  slug:p.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),
  label:p.label,
  usage:'Apply as part of your everyday care routine.',
  stock:20,
  image:{url:`/images/${p.photo}`,alt:p.name},
  published:true,
  archived:false,
  __preview:true
}));
