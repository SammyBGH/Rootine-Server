import dotenv from 'dotenv';
import {fileURLToPath} from 'node:url';
dotenv.config({path:fileURLToPath(new URL('../.env',import.meta.url))});
import express from 'express'; import mongoose from 'mongoose'; import session from 'express-session'; import MongoStore from 'connect-mongo'; import cors from 'cors'; import helmet from 'helmet'; import rateLimit from 'express-rate-limit'; import bcrypt from 'bcryptjs'; import crypto from 'node:crypto'; import multer from 'multer'; import {v2 as cloudinary} from 'cloudinary'; import {z} from 'zod'; import passport from 'passport'; import {Strategy as GoogleStrategy} from 'passport-google-oauth20'; import {Product,User,Order,Review,NewsletterSubscriber} from './models.js'; import {previewProducts} from './previewProducts.js'; import {verifyPaystackWebhook} from './paystack.js';
const app=express(), prod=process.env.NODE_ENV==='production', base=new URL(process.env.APP_BASE_URL||'http://localhost:5173').origin;
const asyncRoute=handler=>(req,res,next)=>Promise.resolve().then(()=>handler(req,res,next)).catch(next);
for(const method of ['get','post','patch','delete']){const register=app[method].bind(app);app[method]=(...args)=>{const [route,...handlers]=args;if(typeof route==='string'&&handlers.length)return register(route,...handlers.map(handler=>typeof handler==='function'&&handler.constructor?.name==='AsyncFunction'?asyncRoute(handler):handler));return register(...args)}}
const paymentsEnabled=process.env.PAYMENTS_ENABLED==='true';
const paystackReferenceSchema=z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const paystackRequest=(url,options={})=>fetch(url,{...options,signal:AbortSignal.timeout(15000)});
const cloudinaryUploadsEnabled=process.env.CLOUDINARY_UPLOADS_ENABLED==='true';
const googleCallbackURL=process.env.GOOGLE_CALLBACK_URL||(process.env.RENDER_EXTERNAL_URL?`${process.env.RENDER_EXTERNAL_URL.replace(/\/$/,'')}/api/auth/google/callback`:'http://localhost:4000/api/auth/google/callback');
const googleAuthConfigured=Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET);
if(googleAuthConfigured)passport.use(new GoogleStrategy({clientID:process.env.GOOGLE_CLIENT_ID,clientSecret:process.env.GOOGLE_CLIENT_SECRET,callbackURL:googleCallbackURL,state:true,pkce:true},async(_accessToken,_refreshToken,profile,done)=>{
  try{
    const googleEmail=profile.emails?.find(item=>item.verified===true)?.value?.trim().toLowerCase();
    if(!googleEmail)return done(null,false);
    const googleId=profile.id;
    let account=await User.findOne({googleId});
    if(account){if(account.email!==googleEmail)return done(null,false);if(googleEmail===process.env.ADMIN_EMAIL?.trim().toLowerCase()&&account.role!=='admin'){account.role='admin';await account.save()}return done(null,account)}
    account=await User.findOne({email:googleEmail});
    if(account&&account.googleId&&account.googleId!==googleId)return done(null,false);
    if(!account)account=new User({email:googleEmail,name:profile.displayName||googleEmail.split('@')[0]});
    account.googleId=googleId;
    if(googleEmail===process.env.ADMIN_EMAIL?.trim().toLowerCase())account.role='admin';
    await account.save();
    done(null,account);
  }catch(error){done(error)}
}));
let databaseReady=false;
let databaseSeeded=false;
mongoose.set('bufferCommands',false);
mongoose.connection.on('connected',()=>{if(databaseSeeded)databaseReady=true;});
mongoose.connection.on('disconnected',()=>{databaseReady=false;});
app.set('trust proxy',1); app.use(helmet()); app.use(cors({origin:base,credentials:true})); app.use('/api/payments/webhook',express.raw({type:'application/json'})); app.use(express.json({limit:'1mb'}));
const sessionStore=prod&&process.env.MONGODB_URI?MongoStore.create({mongoUrl:process.env.MONGODB_URI,collectionName:'sessions'}):undefined;
const apiLimit=rateLimit({windowMs:15*60e3,limit:600,standardHeaders:true,legacyHeaders:false}); const authLimit=rateLimit({windowMs:15*60e3,limit:12,standardHeaders:true,legacyHeaders:false}); const slugify=s=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const admin=(req,res,next)=>req.session.user?.role==='admin'?next():res.status(403).json({error:'Admin access required'});
const user=(req,res,next)=>req.session.user?next():res.status(401).json({error:'Please sign in'});
app.get('/api/health/live',(_,res)=>res.json({ok:true}));
app.get('/api/health',(_,res)=>res.status(databaseReady?200:503).json({ok:databaseReady,database:databaseReady?'ready':'unavailable'}));
app.use('/api',(req,res,next)=>{res.setHeader('Cache-Control','no-store');next()});
app.use('/api',apiLimit);
app.use('/api',(req,res,next)=>{const readOnlyProductPreview=!prod&&req.method==='GET'&&(req.path==='/products'||req.path.startsWith('/products/'));return databaseReady||readOnlyProductPreview?next():res.status(503).json({error:'The API is running, but the database is temporarily unavailable.',code:'DATABASE_UNAVAILABLE'})});
app.use('/api',(req,res,next)=>{if(['GET','HEAD','OPTIONS'].includes(req.method)||req.path==='/payments/webhook')return next();if(req.get('origin')!==base)return res.status(403).json({error:'Request origin is not allowed'});next()});
const sessionSecret=process.env.SESSION_SECRET||(prod?crypto.randomBytes(48).toString('base64url'):'dev-only-change-this-secret');
if(prod&&!process.env.SESSION_SECRET)console.error('SESSION_SECRET is missing; using an ephemeral secret, so sessions will reset when this process restarts.');
app.use(session({name:prod?'__Host-rootine.sid':'rootine.sid',secret:sessionSecret,resave:false,saveUninitialized:false,store:sessionStore,cookie:{httpOnly:true,sameSite:prod?'none':'lax',secure:prod,path:'/',maxAge:7*864e5}}));
app.use(passport.initialize());
app.get('/api/auth/csrf',(req,res)=>{if(!req.session.csrfToken)req.session.csrfToken=crypto.randomBytes(32).toString('base64url');req.session.save(err=>err?res.status(503).json({error:'Could not start a secure session'}):res.json({token:req.session.csrfToken}))});
app.use('/api',(req,res,next)=>{if(['GET','HEAD','OPTIONS'].includes(req.method)||req.path==='/payments/webhook')return next();const expected=Buffer.from(req.session?.csrfToken||''),actual=Buffer.from(req.get('x-csrf-token')||'');if(!expected.length||expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return res.status(403).json({error:'Security token missing or expired. Refresh and try again.'});next()});
const establishSession=(req,res,u,status=200)=>new Promise((resolve,reject)=>{req.session.regenerate(err=>{if(err)return reject(err);req.session.user={id:String(u._id),name:u.name,email:u.email,role:u.role};req.session.csrfToken=crypto.randomBytes(32).toString('base64url');req.session.save(saveErr=>{if(saveErr)return reject(saveErr);res.status(status).json({user:req.session.user,csrfToken:req.session.csrfToken});resolve()})})});
app.get('/api/products',async(req,res)=>{if(!databaseReady&&!prod){const list=previewProducts.filter(p=>!req.query.category||p.category===req.query.category);return res.json(list)}try{const q={published:true,archived:{$ne:true}};if(req.query.category)q.category=req.query.category;const list=await Product.find(q).sort({createdAt:-1}).lean();res.json(list)}catch{res.status(503).json({error:'Store is temporarily unavailable'})}});
app.get('/api/products/:slug',async(req,res)=>{if(!databaseReady&&!prod){const p=previewProducts.find(item=>item.slug===req.params.slug);return p?res.json(p):res.status(404).json({error:'Product not found'})}const p=await Product.findOne({slug:req.params.slug,published:true,archived:{$ne:true}});p?res.json(p):res.status(404).json({error:'Product not found'})});
app.get('/api/products/:slug/reviews',async(req,res)=>{const p=await Product.findOne({slug:req.params.slug,published:true,archived:{$ne:true}}).select('_id');if(!p)return res.status(404).json({error:'Product not found'});const reviews=await Review.find({product:p._id,status:'approved'}).sort({createdAt:-1}).limit(50).populate('user','name').lean();res.json(reviews.map(r=>({id:String(r._id),rating:r.rating,title:r.title,body:r.body,createdAt:r.createdAt,reviewer:r.user?.name?.trim().split(/\s+/)[0]||'Customer'})))});
const reviewSubmissionSchema=z.object({rating:z.number().int().min(1).max(5),title:z.string().trim().min(3).max(120),body:z.string().trim().min(10).max(1200)}).strict();
app.post('/api/products/:id/reviews',user,authLimit,async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid product id'});const parsed=reviewSubmissionSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const p=await Product.findOne({_id:req.params.id,published:true,archived:{$ne:true}}).select('_id');if(!p)return res.status(404).json({error:'Product not found'});const purchase=await Order.findOne({paymentStatus:'success','items.product':p._id,$or:[{user:req.session.user.id},{$expr:{$eq:[{$toLower:{$ifNull:['$customer.email','']}},req.session.user.email.toLowerCase()]}}]}).select('_id').lean();if(!purchase)return res.status(403).json({error:'Reviews are available to customers with a completed purchase of this product.'});try{const review=await Review.create({product:p._id,user:req.session.user.id,order:purchase._id,...parsed.data});res.status(201).json({ok:true,status:review.status,message:'Thanks for your review. It will appear after the store team approves it.'})}catch(e){if(e.code===11000)return res.status(409).json({error:'You have already submitted a review for this product.'});throw e}});
app.post('/api/auth/register',authLimit,async(req,res)=>{try{const d=z.object({name:z.string().min(2).max(100),email:z.string().email(),password:z.string().min(10).max(128)}).parse(req.body);const email=d.email.toLowerCase(),ownerEmail=process.env.ADMIN_EMAIL?.toLowerCase(),passwordHash=await bcrypt.hash(d.password,12);let u=await User.findOne({email});if(u){if(email!==ownerEmail||u.passwordHash||u.googleId)return res.status(409).json({error:'Email is already registered'});u.name=d.name;u.passwordHash=passwordHash;u.role='admin';await u.save()}else{u=await User.create({name:d.name,email,passwordHash,role:email===ownerEmail?'admin':'customer'})}await establishSession(req,res,u,201)}catch(e){res.status(400).json({error:e.issues?.[0]?.message||'Could not create account'})}});app.post('/api/auth/login',authLimit,async(req,res)=>{const d=z.object({email:z.string().email(),password:z.string().min(1)}).safeParse(req.body);if(!d.success)return res.status(400).json({error:'Enter a valid email and password'});const u=await User.findOne({email:d.data.email.toLowerCase()});if(!u?.passwordHash||!await bcrypt.compare(d.data.password,u.passwordHash))return res.status(401).json({error:'Email or password is incorrect'});if(u.email===process.env.ADMIN_EMAIL?.trim().toLowerCase()&&u.role!=='admin'){u.role='admin';await u.save()}await establishSession(req,res,u)});
app.get('/api/auth/me',(req,res)=>res.json({user:req.session.user||null})); app.post('/api/auth/logout',(req,res)=>req.session.destroy(()=>{res.clearCookie(prod?'__Host-rootine.sid':'rootine.sid',{path:'/',secure:prod,sameSite:prod?'none':'lax'});res.json({ok:true})}));
app.get('/api/auth/google',authLimit,(req,res,next)=>{if(!googleAuthConfigured)return res.status(503).json({error:'Google sign-in is not configured on the server'});passport.authenticate('google',{scope:['profile','email']})(req,res,next)});
app.get('/api/auth/google/callback',authLimit,(req,res,next)=>{if(!googleAuthConfigured)return res.redirect(`${base}/account?google=unavailable`);passport.authenticate('google',{session:false},(error,account)=>{if(error||!account)return res.redirect(`${base}/account?google=failed`);req.session.regenerate(sessionError=>{if(sessionError)return res.redirect(`${base}/account?google=failed`);req.session.user={id:String(account._id),name:account.name,email:account.email,role:account.role};req.session.csrfToken=crypto.randomBytes(32).toString('base64url');req.session.save(saveError=>res.redirect(`${base}/account?google=${saveError?'failed':'success'}`))})})(req,res,next)});
const secureImageUrl=z.string().url().max(2048).refine(value=>new URL(value).protocol==='https:',{message:'Product images must use HTTPS'});
const productImageSchema=z.object({url:secureImageUrl,publicId:z.string().max(255).optional(),alt:z.string().max(255).optional()}).strict();
const productPatchSchema=z.object({name:z.string().min(2).max(120).optional(),description:z.string().min(5).max(5000).optional(),category:z.string().min(2).max(80).optional(),label:z.string().max(80).optional(),size:z.string().min(1).max(40).optional(),price:z.number().nonnegative().max(1000000).optional(),stock:z.number().int().nonnegative().max(1000000).optional(),ingredients:z.string().max(2000).optional(),usage:z.string().max(2000).optional(),image:productImageSchema.nullable().optional(),published:z.boolean().optional(),archived:z.boolean().optional()}).strict();
const productCreateSchema=z.object({name:z.string().min(2).max(120),description:z.string().min(5).max(5000),category:z.string().min(2).max(80),label:z.string().max(80).optional(),size:z.string().min(1).max(40),price:z.number().nonnegative().max(1000000),stock:z.number().int().nonnegative().max(1000000),ingredients:z.string().max(2000).optional(),usage:z.string().max(2000).optional(),image:productImageSchema.optional(),published:z.boolean().optional()}).strict();
const checkoutSchema=z.object({name:z.string().trim().min(2).max(100),email:z.string().trim().email().max(254),phone:z.string().trim().min(7).max(30),address:z.string().trim().min(8).max(500),items:z.array(z.object({productId:z.string().regex(/^[a-f0-9]{24}$/i),quantity:z.number().int().min(1).max(20)}).strict()).min(1).max(50)}).strict();
app.post('/api/orders',authLimit,async(req,res)=>{if(!paymentsEnabled||!process.env.PAYSTACK_SECRET_KEY)return res.status(503).json({error:'Online checkout is temporarily paused while payment processing is disabled.'});const parsed=checkoutSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const sessionDb=await mongoose.startSession();try{let result;await sessionDb.withTransaction(async()=>{const ids=parsed.data.items.map(i=>i.productId);const products=await Product.find({_id:{$in:ids},published:true,archived:{$ne:true}}).session(sessionDb);if(products.length!==new Set(ids).size)throw Error('A selected product is no longer available');const items=parsed.data.items.map(i=>{const p=products.find(p=>String(p._id)===i.productId);if(!p||p.stock<i.quantity)throw Error(`${p?.name||'Product'} does not have enough stock`);return{product:p._id,name:p.name,slug:p.slug,image:p.image?.url,size:p.size,unitPrice:p.price,quantity:i.quantity}});const subtotal=items.reduce((n,i)=>n+i.unitPrice*i.quantity,0),delivery=subtotal>=300?0:25;const reference='RTN-'+crypto.randomBytes(10).toString('hex').toUpperCase();const [o]=await Order.create([{reference,user:req.session.user?.id,customer:parsed.data,items,subtotal,delivery,total:subtotal+delivery,statusHistory:[{status:'Awaiting payment',source:'system'}]}],{session:sessionDb});result=o});res.status(201).json({order:result,paymentReady:paymentsEnabled&&Boolean(process.env.PAYSTACK_SECRET_KEY)})}catch(e){res.status(409).json({error:e.message||'Could not create order'})}finally{sessionDb.endSession()}});
app.post('/api/payments/initialize',authLimit,async(req,res)=>{
  if(!paymentsEnabled)return res.status(503).json({error:'Payment checkout is disabled to prevent unintended transactions'});
  if(!process.env.PAYSTACK_SECRET_KEY)return res.status(503).json({error:'Payments are not configured'});
  const reference=paystackReferenceSchema.safeParse(req.body?.reference);
  if(!reference.success)return res.status(400).json({error:'Invalid order reference'});
  const o=await Order.findOne({reference:reference.data,paymentStatus:'pending'});
  if(!o)return res.status(404).json({error:'Pending order not found'});
  try{
    const response=await paystackRequest('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:`Bearer ${process.env.PAYSTACK_SECRET_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({email:o.customer.email,amount:Math.round(o.total*100),currency:'GHS',reference:o.reference,callback_url:`${base}/payment/callback?reference=${o.reference}`,metadata:{orderReference:o.reference}})});
    const data=await response.json();
    const checkoutUrl=new URL(data?.data?.authorization_url||'');
    if(!response.ok||!data?.status||checkoutUrl.protocol!=='https:'||checkoutUrl.hostname!=='checkout.paystack.com')throw Error('Payment provider rejected initialization');
    o.paymentReference=o.reference;
    await o.save();
    res.json({url:checkoutUrl.href,reference:o.reference});
  }catch{res.status(502).json({error:'Unable to start payment. Your order remains pending.'})}
});
async function verifyOrder(reference,sessionDb){
  const validReference=paystackReferenceSchema.safeParse(reference);
  if(!validReference.success)return false;
  const response=await paystackRequest(`https://api.paystack.co/transaction/verify/${encodeURIComponent(validReference.data)}`,{headers:{Authorization:`Bearer ${process.env.PAYSTACK_SECRET_KEY}`}});
  const result=await response.json();
  if(!response.ok||!result?.status||result.data?.status!=='success')return false;
  const o=await Order.findOne({reference:validReference.data}).session(sessionDb);
  if(!o||o.paymentStatus==='success'||result.data.currency!=='GHS'||result.data.amount!==Math.round(o.total*100)||result.data.reference!==validReference.data)return Boolean(o?.paymentStatus==='success');
  for(const item of o.items){const p=await Product.findOneAndUpdate({_id:item.product,$expr:{$gte:['$stock',item.quantity]}},{$inc:{stock:-item.quantity}},{new:true,session:sessionDb});if(!p)throw Error('Inventory changed before payment confirmation')}
  o.paymentStatus='success';if(o.fulfillment!=='To pack'){o.fulfillment='To pack';o.statusHistory.push({status:'To pack',source:'system'})}o.paidAt=new Date();await o.save({session:sessionDb});return true;
}
app.post('/api/payments/webhook',async(req,res)=>{
  if(!verifyPaystackWebhook(req.body,{modernHeader:req.get('paystack-signature'),legacyHeader:req.get('x-paystack-signature'),webhookSecret:process.env.PAYSTACK_WEBHOOK_SECRET,secretKey:process.env.PAYSTACK_SECRET_KEY}))return res.sendStatus(401);
  let event;try{event=JSON.parse(req.body.toString('utf8'))}catch{return res.sendStatus(400)}
  if(event.event==='charge.success'){
    const s=await mongoose.startSession();
    try{await s.withTransaction(()=>verifyOrder(event.data?.reference,s))}catch(e){console.error('Payment reconciliation failed',e.message);return res.sendStatus(409)}finally{s.endSession()}
  }
  res.sendStatus(200);
});
app.post('/api/payments/verify/:reference',async(req,res)=>{
  if(!process.env.PAYSTACK_SECRET_KEY)return res.status(503).json({error:'Payments are not configured'});
  if(!paystackReferenceSchema.safeParse(req.params.reference).success)return res.status(400).json({error:'Invalid payment reference'});
  const s=await mongoose.startSession();
  try{let paid=false;await s.withTransaction(async()=>{paid=await verifyOrder(req.params.reference,s)});res.json({status:paid?'success':'pending'})}catch(e){res.status(409).json({error:e.message})}finally{s.endSession()}
});
app.get('/api/orders/mine',user,async(req,res)=>res.json(await Order.find({user:req.session.user.id}).sort({createdAt:-1}).lean()));
app.post('/api/orders/track',rateLimit({windowMs:15*60e3,limit:20,standardHeaders:true,legacyHeaders:false}),async(req,res)=>{const input=z.object({reference:z.string().trim().regex(/^RTN-[A-F0-9]{20}$/i),email:z.string().trim().email().max(254)}).strict().safeParse(req.body);if(!input.success)return res.status(400).json({error:'Enter a valid order reference and checkout email'});const order=await Order.findOne({reference:input.data.reference.toUpperCase()}).lean();const isOwner=order&&req.session.user?.id===String(order.user);const emailMatches=order?.customer?.email?.trim().toLowerCase()===input.data.email.toLowerCase();if(!order||(!isOwner&&!emailMatches))return res.status(404).json({error:'Order not found or details do not match'});res.json({reference:order.reference,createdAt:order.createdAt,updatedAt:order.updatedAt,total:order.total,currency:order.currency,paymentStatus:order.paymentStatus,fulfillment:order.fulfillment,statusHistory:order.statusHistory||[],items:(order.items||[]).map(({name,slug,image,size,unitPrice,quantity})=>({name,slug,image,size,unitPrice,quantity}))})});
app.get('/api/admin/products',admin,async(req,res)=>res.json(await Product.find().sort({createdAt:-1}).lean()));
app.post('/api/admin/products',admin,async(req,res)=>{const parsed=productCreateSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});const slug=slugify(parsed.data.name);if(!slug)return res.status(400).json({error:'Product name needs at least one letter or number'});try{const p=await Product.create({...parsed.data,slug});res.status(201).json(p)}catch(e){res.status(e.code===11000?409:400).json({error:e.code===11000?'A product with a similar name already exists. Edit its name or update the existing product.':'Could not save product'})}});
app.patch('/api/admin/products/:id',admin,async(req,res)=>{const d=productPatchSchema.safeParse(req.body);if(!d.success)return res.status(400).json({error:d.error.issues[0].message});if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid product id'});const update={...d.data};if(update.name){update.slug=slugify(update.name);if(!update.slug)return res.status(400).json({error:'Product name needs at least one letter or number'})}if(update.archived===true)update.published=false;try{const p=await Product.findByIdAndUpdate(req.params.id,update,{new:true,runValidators:true});p?res.json(p):res.status(404).json({error:'Product not found'})}catch(e){res.status(e.code===11000?409:400).json({error:e.code===11000?'A product with a similar name already exists. Edit its name or update the existing product.':'Could not update product'})}});
app.delete('/api/admin/products/:id',admin,async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid product id'});if(req.query.permanent==='true'){const referenced=await Order.exists({'items.product':req.params.id});if(referenced)return res.status(409).json({error:'This product appears in order history. It is hidden from customers, but must remain for order records.'});const removed=await Product.findByIdAndDelete(req.params.id);return removed?res.json({ok:true,deleted:true}):res.status(404).json({error:'Product not found'})}const p=await Product.findByIdAndUpdate(req.params.id,{published:false,archived:true},{new:true});p?res.json({ok:true,archived:true}):res.status(404).json({error:'Product not found'})});
cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET});
app.post('/api/admin/images',admin,multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024},fileFilter:(_,f,cb)=>cb(null,['image/jpeg','image/png','image/webp'].includes(f.mimetype))}).single('image'),async(req,res)=>{if(!cloudinaryUploadsEnabled)return res.status(503).json({error:'Image uploads are disabled until the Cloudinary plan is confirmed'});if(!req.file)return res.status(400).json({error:'Choose a PNG, JPEG, or WebP image under 5 MB'});const b=req.file.buffer;const valid=req.file.mimetype==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):req.file.mimetype==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP';if(!valid)return res.status(400).json({error:'Image content does not match its file type'});if(!process.env.CLOUDINARY_CLOUD_NAME)return res.status(503).json({error:'Image storage is not configured'});try{const result=await new Promise((resolve,reject)=>{const stream=cloudinary.uploader.upload_stream({folder:'rootine/products',resource_type:'image'},(e,r)=>e?reject(e):resolve(r));stream.end(req.file.buffer)});res.status(201).json({url:result.secure_url,publicId:result.public_id,alt:req.file.originalname})}catch{res.status(502).json({error:'Image upload failed; product data was not changed'})}});
app.get('/api/admin/orders',admin,async(req,res)=>{const q={};if(req.query.paymentStatus)q.paymentStatus=req.query.paymentStatus;if(req.query.fulfillment)q.fulfillment=req.query.fulfillment;res.json(await Order.find(q).sort({createdAt:-1}).lean())});
app.patch('/api/admin/orders/:id',admin,async(req,res)=>{const status=z.enum(['Awaiting payment','To pack','Being made','On the way','Delivered','Cancelled']).safeParse(req.body.fulfillment);if(!status.success)return res.status(400).json({error:'Invalid fulfillment status'});const o=await Order.findById(req.params.id);if(!o)return res.status(404).json({error:'Order not found'});if(status.data==='Cancelled'&&o.paymentStatus==='pending')o.paymentStatus='abandoned';if(o.fulfillment!==status.data){o.fulfillment=status.data;o.statusHistory.push({status:status.data,source:'admin'})}await o.save();res.json(o)});
app.get('/api/admin/metrics',admin,async(_,res)=>{const [orders,paid]=await Promise.all([Order.countDocuments(),Order.aggregate([{$match:{paymentStatus:'success'}},{$group:{_id:null,revenue:{$sum:'$total'},count:{$sum:1}}}])]);res.json({orders,paidOrders:paid[0]?.count||0,revenue:paid[0]?.revenue||0})});
async function refreshProductRating(productId){const [summary]=await Review.aggregate([{$match:{product:new mongoose.Types.ObjectId(productId),status:'approved'}},{$group:{_id:'$product',average:{$avg:'$rating'},count:{$sum:1}}}]);await Product.updateOne({_id:productId},{$set:{ratingAverage:summary?Math.round(summary.average*100)/100:0,ratingCount:summary?.count||0}})}
app.get('/api/admin/reviews',admin,async(req,res)=>{const status=z.enum(['pending','approved','rejected']).safeParse(req.query.status||'pending');if(!status.success)return res.status(400).json({error:'Invalid review status'});const rows=await Review.find({status:status.data}).sort({createdAt:-1}).limit(200).populate('product','name slug').populate('user','name email').lean();res.json(rows.map(r=>({id:String(r._id),rating:r.rating,title:r.title,body:r.body,status:r.status,createdAt:r.createdAt,product:r.product,user:r.user}))) });
app.patch('/api/admin/reviews/:id',admin,async(req,res)=>{if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:'Invalid review id'});const status=z.enum(['approved','rejected']).safeParse(req.body.status);if(!status.success)return res.status(400).json({error:'Choose approve or reject'});const review=await Review.findByIdAndUpdate(req.params.id,{status:status.data},{new:true});if(!review)return res.status(404).json({error:'Review not found'});await refreshProductRating(review.product);res.json({ok:true,status:review.status})});
app.post('/api/newsletter',async(req,res)=>{const email=z.string().trim().email().max(254).safeParse(req.body.email);if(!email.success)return res.status(400).json({error:'Enter a valid email'});try{await NewsletterSubscriber.updateOne({email:email.data.toLowerCase()},{$setOnInsert:{email:email.data.toLowerCase()}},{upsert:true});res.status(201).json({ok:true,message:'Thanks for joining us.'})}catch(e){if(e.code===11000)return res.status(200).json({ok:true,message:'You are already on the list.'});throw e}});
app.use((err,req,res,next)=>{console.error('Request failed',err.message);res.status(500).json({error:'Something went wrong. Please try again.'})});
const port=process.env.PORT||4000;
const databaseUri=process.env.MONGODB_URI||'mongodb://127.0.0.1:27017/rootine';
async function seedDatabase(){
  const legacySeedImage='https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=80';
  const defaults=[
    ['Avocado & Neem Night Balm','Moisturiser','50 g',52,'A rich night balm featuring avocado and neem, designed as a comforting final step in an evening skincare routine.','Avocado oil, neem oil','rootine-avocado-neem-night-balm.jpg','Evening care','Warm a small amount between clean fingertips and press gently onto clean, dry skin as the last step of your evening routine. Patch test before first use.'],
    ['Lemongrass & Tea Tree Spot Oil','Face care','10 ml',35,'A concentrated botanical oil blend featuring lemongrass and tea tree for occasional, targeted use.','Lemongrass oil, tea tree oil','rootine-lemongrass-tea-tree-spot-oil.jpg','Targeted care','Patch test first. Apply a tiny amount only to the intended area; avoid eyes, lips, and broken or irritated skin. Discontinue if irritation occurs.'],
    ['Arnica & Hemp Relief Salve','Body care','50 g',48,'A balm-textured salve featuring arnica and hemp in a convenient tin for everyday skin care.','Arnica, hemp oil','rootine-arnica-hemp-relief-salve.jpg','Everyday care','Warm a small amount between fingertips and smooth onto clean, dry skin. For external use only; avoid eyes and broken or irritated skin. Patch test first.'],
    ['Baobab & Green Tea Lotion','Body care','200 ml',58,'A light daily body lotion featuring baobab and green tea in a simple pump bottle.','Baobab oil, green tea','rootine-baobab-green-tea-lotion.jpg','Daily moisture','Massage onto clean skin as needed. Patch test before first use and avoid contact with eyes.'],
    ['Moringa & Shea Herbal Soap Bar','Body care','100 g',24,'A handcrafted-style cleansing bar featuring moringa and shea, wrapped in a simple paper sleeve.','Moringa, shea','rootine-moringa-shea-herbal-soap.jpg','Small batch','Lather with water between hands or on a washcloth, then rinse thoroughly. Keep the bar dry between uses.'],
    ['Aloe & Cucumber Gel Cleanser','Face care','120 ml',38,'A fresh-feeling gel cleanser featuring aloe and cucumber for a simple daily face-washing step.','Aloe, cucumber','rootine-aloe-cucumber-gel-cleanser.jpg','Gentle cleanse','Apply to damp skin, massage gently, and rinse well with lukewarm water. Avoid direct contact with eyes.'],
    ['Matcha & Bentonite Clay Mask','Face care','75 g',46,'A clay mask featuring matcha and bentonite, made for a slower, occasional care ritual.','Matcha, bentonite clay','rootine-matcha-bentonite-clay-mask.jpg','Weekly ritual','Apply a thin layer to clean skin, avoiding the eyes and lips. Rinse before the mask fully dries; use occasionally and patch test first.'],
    ['Whipped Shea Butter','Body care','100 g',45,'A rich, whipped shea butter with a simple texture for everyday body care.','Shea butter','rootine-whipped-shea-butter.jpg','Rich moisture','Warm a small amount between palms and smooth over clean skin. Adjust the amount to suit your skin.'],
    ['Botanical Glow Oil','Face care','30 ml',55,'A lightweight-feeling botanical face oil in an amber glass bottle for a considered skincare routine.','Botanical oils','rootine-botanical-glow-oil.jpg','Daily ritual','After cleansing and moisturizing, warm two or three drops between palms and gently press onto skin. Patch test before first use.']
  ];
  for(const [name,category,size,price,description,ingredients,photo,label,usage] of defaults){
    const slug=slugify(name);
    const image={url:`${base}/images/${photo}`,alt:name};
    await Product.updateOne({slug},{$setOnInsert:{name,slug,category,size,price,description,ingredients,usage,label,stock:20,published:true,image}},{upsert:true});
    await Product.updateOne({slug,'image.url':legacySeedImage},{$set:{image,label}});
  }
  await Product.updateMany({slug:{$in:['dewdrop-face-oil','honey-oat-cleanser','cloud-cream','soft-focus-lip-balm']}},{$set:{published:false,archived:true}});
  if(process.env.ADMIN_EMAIL){const email=process.env.ADMIN_EMAIL.toLowerCase();await User.updateOne({email},{$setOnInsert:{name:'Rootine Owner',email,role:'admin'}},{upsert:true});}
}
let reconnectDelay=1000;
async function connectWithRetry(){
  while(!databaseReady){
    try{
      await mongoose.connect(databaseUri,{serverSelectionTimeoutMS:5000,connectTimeoutMS:5000});
      await seedDatabase();
      databaseSeeded=true;
      databaseReady=true;
      reconnectDelay=1000;
      console.log('MongoDB connection ready');
    }catch(e){
      databaseReady=false;
      if(e.code==='ETIMEOUT'&&e.syscall==='queryTxt')console.error('MongoDB Atlas DNS TXT lookup timed out; API remains available and will retry.');
      else console.error('MongoDB unavailable; API remains available and will retry:',e.message);
      await new Promise(resolve=>setTimeout(resolve,reconnectDelay));
      reconnectDelay=Math.min(reconnectDelay*2,30000);
    }
  }
}
app.listen(port,prod?'0.0.0.0':'127.0.0.1',()=>console.log(`Rootine API listening on ${port}`));
void connectWithRetry();





