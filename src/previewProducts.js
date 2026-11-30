const photo='https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=80';
const preview=[
  {name:'Dewdrop Face Oil',category:'Face care',size:'30 ml',price:28,description:'Rosehip, jojoba, and squalane. A simple botanical blend for your everyday ritual.',ingredients:'Rosehip, jojoba, squalane'},
  {name:'Honey & Oat Cleanser',category:'Face care',size:'120 ml',price:22,description:'A gentle-feeling daily cleanse with colloidal oats and honey.',ingredients:'Colloidal oats, honey'},
  {name:'Cloud Cream',category:'Moisturiser',size:'50 g',price:32,description:'A comforting daily cream made with shea butter, aloe, and calendula.',ingredients:'Shea butter, aloe, calendula'},
  {name:'Soft Focus Lip Balm',category:'Body care',size:'15 g',price:14,description:'Everyday lip care with cocoa butter, beeswax, and vanilla.',ingredients:'Cocoa butter, beeswax, vanilla'}
];

export const previewProducts=preview.map(p=>({
  ...p,
  _id:`preview-${p.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`,
  slug:p.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),
  label:'Small batch',
  usage:'Apply as part of your everyday care routine.',
  stock:20,
  image:{url:photo,alt:p.name},
  published:true,
  archived:false,
  __preview:true
}));
