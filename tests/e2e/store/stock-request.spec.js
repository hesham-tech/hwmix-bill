import {test,expect} from '@playwright/test'
test.use({actionTimeout:15000})
const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#ddd"/></svg>')
const base={id:1,name:'منتج توفير',price:100,quantity:3,default_variant_id:11,stock_status:'in_stock',image,images:[{id:1,url:image}],vendor:{id:2,name:'بائع الاختبار'},variants:[{id:11,name:'خيار متوفر',price:100,available_stock:3},{id:12,name:'خيار نافد',price:120,available_stock:0}]}
async function setup(page,product=base){
 const sent=[];await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.protocol==='data:'||['localhost','127.0.0.1'].includes(u.hostname))return route.fallback();return route.abort()})
 await page.route('**/api/v1/**',async route=>{const req=route.request(),p=new URL(req.url()).pathname;let data=[];
 if(p.endsWith('/products/1'))data=product;
 else if(p.endsWith('/stock-request')){sent.push(req.postDataJSON());return route.fulfill({status:201,json:{success:true,data:{request_id:1,available_stock:0}}})}
 else if(p.endsWith('/contact'))data={email:'support@example.test',phone:'01012345678',address:'مصر'};
 else if(p.endsWith('/checkout-config'))data={enabled:false,governorates:[]};
 await route.fulfill({json:{data}}) });await page.goto('/store/product/1');await expect(page.getByRole('heading',{name:'منتج توفير',exact:true})).toBeVisible();return sent
}
const control=page=>page.locator('.quantity-actions .store-qty-wrapper')
test('zero-stock product can request one while buying remains disabled',async({page})=>{
 await page.setViewportSize({width:390,height:844});const product={...base,quantity:0,stock_status:'out_of_stock',variants:[{...base.variants[0],available_stock:0}]};const sent=await setup(page,product);const q=control(page);await expect(q.getByRole('spinbutton')).toBeEnabled();await expect(page.getByRole('button',{name:'شراء الآن',exact:true})).toBeDisabled();await q.getByRole('button',{name:'طلب توفير المنتج',exact:true}).click();await expect(q).toContainText('تم تسجيل');expect(sent[0]).toMatchObject({variant_id:11,requested_quantity:1})
})
test('out-of-stock variant is keyboard selectable for restock but cannot be purchased',async({page})=>{
 const sent=await setup(page);const option=page.getByRole('button',{name:/خيار نافد/});await option.focus();await page.keyboard.press('Enter');await expect(option).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('button',{name:'شراء الآن',exact:true})).toBeDisabled();await control(page).getByRole('button',{name:'طلب توفير المنتج',exact:true}).click();await expect.poll(()=>sent.length).toBe(1);expect(sent[0].variant_id).toBe(12)
})
test('late response never marks a different option as requested',async({page})=>{
 await setup(page);let finish,started=false;await page.route('**/stock-request',async r=>{started=true;await new Promise(resolve=>finish=resolve);await r.fulfill({status:201,json:{data:{request_id:1}}})});const q=control(page);await q.getByRole('spinbutton').fill('5');await q.getByRole('button',{name:'طلب توفير المنتج',exact:true}).click();await expect.poll(()=>started).toBe(true);await page.getByRole('button',{name:/خيار نافد/}).click();finish();await expect(q.getByRole('button',{name:'طلب توفير المنتج',exact:true})).toBeVisible();await expect(q).not.toContainText('تم تسجيل')
})
test('editable quantity reaches the cart and stock counts stay hidden within the limit',async({page})=>{
 await setup(page);const q=control(page);await q.getByRole('spinbutton').fill('2');await q.getByRole('spinbutton').press('Tab');await expect(q).not.toContainText('الكمية المتوفرة');await page.locator('.quantity-actions').getByRole('button',{name:'أضف للسلة',exact:true}).click();await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('hwnix_store_cart')||'[]')[0]?.quantity)).toBe(2)
})
test('quantity and shortage action fit mobile tablet and desktop',async({page})=>{
 await setup(page);for(const width of [360,390,768,959,960,1440]){await page.setViewportSize({width,height:900});const q=control(page);await q.getByRole('spinbutton').fill('12');await q.getByRole('button',{name:'طلب توفير المنتج',exact:true}).scrollIntoViewIfNeeded();await expect(q.getByRole('button',{name:'طلب توفير المنتج',exact:true})).toBeInViewport();if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)){console.log('OVERFLOW',width,await page.evaluate(()=>[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,cls:e.className,rect:e.getBoundingClientRect()})).filter(x=>x.rect.width&&(x.rect.right>innerWidth+1||x.rect.left< -1)).slice(0,14).map(x=>({tag:x.tag,cls:String(x.cls),left:x.rect.left,right:x.rect.right,width:x.rect.width}))));await page.screenshot({path:process.env.TEMP+'/hwnix-stock-overflow-'+width+'.png'})}await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'viewport '+width).toBe(true);if([390,1440].includes(width))await page.screenshot({path:process.env.TEMP+'/hwnix-stock-fixed-'+width+'.png',fullPage:false})}
})

for(const surface of ['cart-page','cart-drawer'])test('stock requests work from '+surface,async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.addInitScript(()=>localStorage.setItem('hwnix_store_cart',JSON.stringify([{variantId:11,productId:1,companyId:2,companyName:'بائع الاختبار',productName:'منتج توفير',unitPrice:100,quantity:1,maxStock:3}])));const sent=await setup(page);let area;
 if(surface==='cart-page'){await page.goto('/store/cart');area=page.getByRole('main').locator('.store-qty-wrapper')}
 else{await page.locator('.store-mobile-bottom-nav').getByRole('button',{name:/السلة/}).click();area=page.getByRole('navigation',{name:'سلة التسوق',exact:true}).locator('.store-qty-wrapper')}
 await area.getByRole('spinbutton').fill('10');await area.getByRole('button',{name:'طلب توفير المنتج',exact:true}).click();await expect(area).toContainText('تم تسجيل');expect(sent[0]).toMatchObject({variant_id:11,requested_quantity:10,source:'cart'});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})
