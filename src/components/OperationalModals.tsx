import React, { useState } from 'react';
import { Mail, Phone, Send, User, X } from 'lucide-react';
import { MaintenanceRecord, Vehicle } from '../types/fleet';

interface MaintenanceModalProps {
  mode: 'service' | 'breakdown';
  vehicle: Vehicle;
  onClose: () => void;
  onSubmit: (record: Omit<MaintenanceRecord, 'id' | 'date' | 'status'>) => void;
}

export const MaintenanceModal: React.FC<MaintenanceModalProps> = ({
  mode,
  vehicle,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState(
    mode === 'breakdown'
      ? 'بررسی هشدار سلامت ردیاب یا وضعیت فنی خودرو'
      : 'سرویس دوره‌ای و بازبینی نگهداری پیشگیرانه (PM)'
  );
  const [workshop, setWorkshop] = useState('تعمیرگاه مرکزی');
  const [priority, setPriority] = useState<'عادی' | 'فوری' | 'بحرانی'>(
    mode === 'breakdown' ? 'بحرانی' : 'فوری'
  );
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSubmit({
      vehicleCode: vehicle.code,
      type: mode,
      title: title.trim(),
      workshop,
      priority,
      notes: notes.trim() || 'ثبت‌شده از پنل عملیات نکسورا',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-primary-dark/50 flex items-center justify-center p-md">
      <div className="w-full max-w-[460px] bg-surface border border-border-standard rounded-sm shadow-lg overflow-hidden">
        <div className="px-md py-sm bg-primary text-on-primary flex items-center justify-between">
          <h3 className="font-headline text-headline-md">
            {mode === 'breakdown' ? 'ثبت گزارش خرابی و بررسی فنی' : 'ثبت دستور کار سرویس (PM)'} —{' '}
            <span dir="ltr" className="font-code">
              {vehicle.code}
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="text-primary-light hover:text-on-primary cursor-pointer"
          >
            <X className="w-[16px] h-[16px]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-md space-y-sm">
          <div>
            <label className="block font-label text-label-md text-text-secondary mb-xs">
              عنوان اقدام فنی
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
            />
          </div>

          <div className="grid grid-cols-2 gap-sm">
            <div>
              <label className="block font-label text-label-md text-text-secondary mb-xs">
                واحد / تعمیرگاه
              </label>
              <select
                value={workshop}
                onChange={(e) => setWorkshop(e.target.value)}
                className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
              >
                <option value="تعمیرگاه مرکزی">تعمیرگاه مرکزی</option>
                <option value="تعمیرگاه افق چکاد">تعمیرگاه افق چکاد</option>
                <option value="تیم سیار ترمینال">تیم سیار ترمینال</option>
              </select>
            </div>
            <div>
              <label className="block font-label text-label-md text-text-secondary mb-xs">
                اولویت
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'عادی' | 'فوری' | 'بحرانی')
                }
                className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
              >
                <option value="عادی">عادی</option>
                <option value="فوری">فوری</option>
                <option value="بحرانی">بحرانی</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md text-text-secondary mb-xs">
              توضیحات کارشناس
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="شرح علائم، فشار روغن یا قطعات مورد نیاز..."
              className="w-full p-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
            />
          </div>

          <div className="flex items-center justify-end gap-sm pt-xs border-t border-border-divider">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-md rounded-sm border border-border-input bg-surface text-text-primary hover:bg-surface-hover font-label text-label-md cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md cursor-pointer"
            >
              ثبت نهایی
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface EditVehicleModalProps {
  vehicle: Vehicle;
  onClose: () => void;
  onSave: (updates: Partial<Vehicle>) => void;
}

export const EditVehicleModal: React.FC<EditVehicleModalProps> = ({
  vehicle,
  onClose,
  onSave,
}) => {
  const [driverName, setDriverName] = useState(vehicle.driverName);
  const [technicalReadiness, setTechnicalReadiness] = useState(vehicle.technicalReadiness);
  const [currentZoneName, setCurrentZoneName] = useState(vehicle.currentZoneName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ driverName, technicalReadiness, currentZoneName });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-primary-dark/50 flex items-center justify-center p-md">
      <div className="w-full max-w-[440px] bg-surface border border-border-standard rounded-sm shadow-lg overflow-hidden">
        <div className="px-md py-sm bg-primary text-on-primary flex items-center justify-between">
          <h3 className="font-headline text-headline-md">
            ویرایش مشخصات کشنده —{' '}
            <span dir="ltr" className="font-code">
              {vehicle.code}
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="text-primary-light hover:text-on-primary cursor-pointer"
          >
            <X className="w-[16px] h-[16px]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-md space-y-sm">
          <div>
            <label className="block font-label text-label-md text-text-secondary mb-xs">
              راننده تخصیص‌یافته
            </label>
            <input
              type="text"
              required
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
            />
          </div>

          <div>
            <label className="block font-label text-label-md text-text-secondary mb-xs">
              وضعیت آمادگی فنی
            </label>
            <select
              value={technicalReadiness}
              onChange={(e) =>
                setTechnicalReadiness(e.target.value as Vehicle['technicalReadiness'])
              }
              className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
            >
              <option value="آماده‌به‌کار">آماده‌به‌کار</option>
              <option value="نیازمند بررسی فنی">نیازمند بررسی فنی</option>
              <option value="در تعمیرگاه">در تعمیرگاه</option>
              <option value="خارج از سرویس">خارج از سرویس</option>
            </select>
          </div>

          <div>
            <label className="block font-label text-label-md text-text-secondary mb-xs">
              منطقه استقرار
            </label>
            <select
              value={currentZoneName}
              onChange={(e) => setCurrentZoneName(e.target.value)}
              className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
            >
              <option value="محوطه بارگیری A">محوطه بارگیری A</option>
              <option value="محوطه بارگیری B">محوطه بارگیری B</option>
              <option value="محوطه تخلیه C">محوطه تخلیه C</option>
              <option value="دپوی کانتینر">دپوی کانتینر</option>
              <option value="پارکینگ کشنده‌ها">پارکینگ کشنده‌ها</option>
              <option value="تعمیرگاه مرکزی">تعمیرگاه مرکزی</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-sm pt-xs border-t border-border-divider">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-md rounded-sm border border-border-input bg-surface text-text-primary hover:bg-surface-hover font-label text-label-md cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md cursor-pointer"
            >
              ذخیره تغییرات
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const HelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 bg-primary-dark/50 flex items-center justify-center p-md">
    <div className="w-full max-w-[520px] bg-surface border border-border-standard rounded-sm shadow-lg overflow-hidden">
      <div className="px-md py-sm bg-primary text-on-primary flex items-center justify-between">
        <h3 className="font-headline text-headline-md">راهنمای سریع سامانه کنترل ناوگان نکسورا</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن"
          className="text-primary-light hover:text-on-primary cursor-pointer"
        >
          <X className="w-[16px] h-[16px]" />
        </button>
      </div>
      <div className="p-md space-y-sm font-body text-body-md text-text-primary">
        <div className="p-sm bg-surface-secondary border border-border-divider rounded-sm">
          <div className="font-headline text-headline-sm text-primary mb-xs">۱. داشبورد مدیریتی و پایش RADPOO</div>
          <p className="text-text-secondary">
            شاخص‌های کلیدی ناوگان بر اساس موجودی واقعی دریافتی از سرور RADPOO محاسبه می‌شوند. در بخش «اتصال و پایش RADPOO» می‌توانید همگام‌سازی دستی، کشف پارامترها، قواعد تایید و بارگذاری اسنپ‌شات JSON مجاز را مدیریت کنید.
          </p>
        </div>
        <div className="p-sm bg-surface-secondary border border-border-divider rounded-sm">
          <div className="font-headline text-headline-sm text-primary mb-xs">۲. مرکز کنترل زنده ناوگان</div>
          <p className="text-text-secondary">
            تنها خودروهای دارای مختصات معتبر روی نقشه دو‌بعدی و سه‌بعدی نمایش داده می‌شوند. وضعیت سلامت برق، باتری ردیاب، سیگنال GSM و دقت GNSS در پایین صفحه قابل مشاهده است.
          </p>
        </div>
        <div className="p-sm bg-surface-secondary border border-border-divider rounded-sm">
          <div className="font-headline text-headline-sm text-primary mb-xs">۳. پرونده جامع ۳۶۰ درجه خودرو</div>
          <p className="text-text-secondary">
            با کلیک روی هر خودرو می‌توانید وضعیت سلامت برق و ردیاب، پارامترهای کشف‌شده، رویدادهای ایمنی/امنیتی تاییدشده، نگهداری پیشگیرانه (PM) و تخصیص راننده را مدیریت کنید.
          </p>
        </div>
        <div className="flex justify-end pt-xs">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md cursor-pointer"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  </div>
);

interface AboutModalProps {
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose, onNotify }) => {
  const [senderName, setSenderName] = useState('');
  const [subject, setSubject] = useState('پیشنهاد یا پشتیبانی سامانه ناوگان');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    onNotify(
      `پیام شما${senderName.trim() ? ` (${senderName.trim()})` : ''} با موفقیت برای مهدی جهانگرد ثبت شد.`
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-primary-dark/50 flex items-center justify-center p-md">
      <div className="w-full max-w-[540px] bg-surface border border-border-standard rounded-sm shadow-lg overflow-hidden">
        <div className="px-md py-sm bg-primary text-on-primary flex items-center justify-between">
          <div>
            <h3 className="font-headline text-headline-md">درباره ما و ارتباط با برنامه‌نویس</h3>
            <div className="font-label text-label-sm text-primary-light mt-[2px]">
              سامانه هوشمند کنترل ناوگان بندری نکسورا — اسکله شهید رجایی
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="text-primary-light hover:text-on-primary cursor-pointer"
          >
            <X className="w-[16px] h-[16px]" />
          </button>
        </div>

        <div className="p-md space-y-md">
          {/* Developer & Operational Identity Card */}
          <div className="p-md bg-surface-secondary border border-border-divider rounded-sm space-y-sm">
            <div className="flex flex-wrap items-center justify-between gap-sm pb-sm border-b border-border-divider">
              <div className="flex items-center gap-sm">
                <div className="w-9 h-9 rounded-sm bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <User className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-label text-label-sm text-text-secondary">طراح و برنامه‌نویس</div>
                  <div className="font-headline text-headline-md text-primary">
                    برنامه نویس: مهدی جهانگرد
                  </div>
                </div>
              </div>
              <span className="px-sm py-[2px] rounded-sm bg-primary-light text-primary font-label text-label-sm">
                جدیت کار بندر
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm font-body text-body-md">
              <a
                href="tel:09127246727"
                className="flex items-center gap-sm p-sm bg-surface border border-border-divider rounded-sm hover:border-primary-action transition-colors"
              >
                <Phone className="w-[15px] h-[15px] text-primary-action shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-label text-label-sm text-text-secondary">شماره تماس</div>
                  <div dir="ltr" className="font-code text-code-md text-text-primary font-medium">
                    09127246727
                  </div>
                </div>
              </a>

              <a
                href="mailto:mehdi.jahangard@gmail.com"
                className="flex items-center gap-sm p-sm bg-surface border border-border-divider rounded-sm hover:border-primary-action transition-colors"
              >
                <Mail className="w-[15px] h-[15px] text-primary-action shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-label text-label-sm text-text-secondary">پست الکترونیک</div>
                  <div dir="ltr" className="font-code text-code-sm text-text-primary font-medium truncate">
                    mehdi.jahangard@gmail.com
                  </div>
                </div>
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-sm pt-xs text-label-sm text-text-secondary font-label">
              <span>بهره‌بردار بندری: جدیت کار بندر</span>
              <span>سرپرست عملیات: امیر جوشعار</span>
            </div>
          </div>

          {/* Interactive About Contact Form */}
          <form onSubmit={handleSubmit} className="space-y-sm">
            <div className="font-headline text-headline-sm text-text-primary">
              ارسال پیام مستقیم به تیم توسعه
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-sm">
              <div>
                <label className="block font-label text-label-sm text-text-secondary mb-xs">
                  نام و نام خانوادگی
                </label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="مثلاً: امیر جوشعار"
                  className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
                />
              </div>
              <div>
                <label className="block font-label text-label-sm text-text-secondary mb-xs">
                  موضوع
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full h-8 px-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
                />
              </div>
            </div>
            <div>
              <label className="block font-label text-label-sm text-text-secondary mb-xs">
                متن پیام
              </label>
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="پیام، درخواست قابلیت جدید یا گزارش فنی خود را بنویسید..."
                className="w-full p-sm rounded-sm border border-border-input bg-surface font-body text-body-md focus:outline-none focus:border-border-focus"
              />
            </div>

            <div className="flex items-center justify-end gap-sm pt-xs border-t border-border-divider">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-md rounded-sm border border-border-input bg-surface text-text-primary hover:bg-surface-hover font-label text-label-md cursor-pointer"
              >
                بستن
              </button>
              <button
                type="submit"
                className="h-8 px-md rounded-sm bg-primary-action text-on-primary-action hover:bg-primary-hover font-label text-label-md inline-flex items-center gap-xs cursor-pointer"
              >
                <Send className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>ارسال پیام</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
