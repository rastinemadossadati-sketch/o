# قرارداد اتاق — راهنمای آنلاین کردن

## امکانات
- ثبت‌نام: نام، کد ملی (با اعتبارسنجی)، موبایل، عکس، فیلم
- ورود با کد ملی + شماره موبایل
- پنل کاربر: دیدن وضعیت (در انتظار / تایید / رد)
- پنل مدیریت: دیدن عکس و فیلم، تایید، رد (با دلیل)، حذف
- فایل‌ها فقط برای مدیر و صاحب فایل قابل دیدن است

## اجرا روی سیستم خودتان (تست)
1. Node.js نسخه ۱۸ یا بالاتر را نصب کنید.
2. در پوشه پروژه:
   npm install
   ADMIN_USER=admin ADMIN_PASS=1234 SECRET=test node server.js
3. آدرس http://localhost:3000 را باز کنید. مدیر: http://localhost:3000/#/admin-login

## آنلاین کردن روی سرور (VPS اوبونتو)
1. یک سرور و دامنه تهیه کنید و دامنه را به IP سرور وصل کنید (رکورد A).
2. نصب Node و ابزارها:
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
   sudo apt install -y nodejs nginx certbot python3-certbot-nginx
   sudo npm i -g pm2
3. پوشه پروژه را روی سرور بگذارید (مثلا /var/www/gharardad-otagh) و:
   cd /var/www/gharardad-otagh && npm install
4. فایل .env.example را به .env کپی کنید و SECRET و ADMIN_PASS را عوض کنید. سپس اجرا:
   set -a; source .env; set +a
   pm2 start server.js --name otagh
   pm2 save && pm2 startup
5. تنظیم nginx (فایل /etc/nginx/sites-available/otagh):
   server {
     server_name example.ir;
     client_max_body_size 70M;
     location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $remote_addr; proxy_set_header X-Forwarded-Proto $scheme; }
   }
   sudo ln -s /etc/nginx/sites-available/otagh /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
6. گواهی HTTPS (رایگان):
   sudo certbot --nginx -d example.ir
   بعد از آن COOKIE_SECURE=1 باشد و pm2 restart otagh --update-env

## نکات مهم
- حتما SECRET و ADMIN_PASS را قبل از انتشار عوض کنید.
- داده‌ها در پوشه data/ ذخیره می‌شوند (db.json و uploads). از آن بکاپ بگیرید.
- این سایت اطلاعات هویتی جمع می‌کند: رضایت کاربر، قوانین حفظ حریم خصوصی و محدودیت دسترسی را رعایت کنید.
- برای ترافیک زیاد بهتر است دیتابیس واقعی (PostgreSQL) جایگزین db.json شود.
