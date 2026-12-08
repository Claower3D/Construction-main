import React from 'react';
import { LEGAL_OPERATOR } from '../data/legal';

const FAQS = [
  {
    q: 'Как работает оценка стоимости по фото?',
    a: 'Вы загружаете фото комнаты, стены или фасада и указываете площадь. Сервис определяет вид работ, считает объёмы и материалы и оценивает стоимость по ценовой базе ЭСН РК (23 864 позиции) с поправкой на регион. Вы получаете три варианта цены: эконом, стандарт и премиум.',
  },
  {
    q: 'Насколько точна проверка дефектов?',
    a: 'Нейросеть обучена на размеченных фото трещин: она отмечает трещины рамкой и показывает уверенность для каждой зоны. Коррозию, сколы, высолы и влагу модель пока не подтверждает — их оценивает инженер на осмотре. Заключение помечено как предварительное, пока его не подтвердит специалист.',
  },
  {
    q: 'Платформа бесплатная?',
    a: 'Оценка стоимости, проверка дефектов и каталоги доступны бесплатно. Платные функции — модули для застройщиков и расширенная аналитика — подключаются по заявке, напишите нам.',
  },
  {
    q: 'Как найти исполнителя?',
    a: 'Откройте каталог подрядчиков и позвоните бригаде напрямую или опубликуйте заказ в ленте — исполнители из вашего города пришлют предложения по цене и срокам. Заявка отправляется без предоплаты: цену и оплату вы согласуете с исполнителем напрямую.',
  },
  {
    q: 'Какие способы оплаты поддерживаются?',
    a: 'Онлайн-оплата через платформу пока подключается. Сейчас заказы, бронь техники и материалы оплачиваются напрямую исполнителю или поставщику — Kaspi, переводом или по счёту для юрлиц.',
  },
  {
    q: 'Есть ли мобильное приложение?',
    a: 'Сайт полностью работает в мобильном браузере. Отдельные приложения для инженера и менеджера CRM доступны для Android, приложение для заказчика готовится.',
  },
];

export default function FaqSection() {
  const openAssistant = () => {
    window.dispatchEvent(new CustomEvent('qazgost_open_assistant'));
  };

  return (
    <section className="lux-section" id="faq" aria-labelledby="lux-faq-title">
      <div className="qg-container lux-faq">
        <div className="lux-faq-aside">
          <header className="lux-head">
            <h2 id="lux-faq-title">Частые вопросы</h2>
            <p>Не нашли ответ? Напишите в чат помощника или сразу в WhatsApp — ответим за пару минут.</p>
          </header>

          <div className="lux-faq-card">
            <div className="lux-faq-badge">
              <span className="lux-faq-dot" aria-hidden="true" />
              <span>Поддержка QazGost · онлайн</span>
            </div>
            <p className="lux-faq-card-desc">
              Поможем с расчётом сметы, подбором подрядчиков, доставкой стройматериалов или подключением модуля для застройщиков.
            </p>
            <div className="lux-faq-stats">
              <div>
                <strong>23 864</strong>
                <span>позиций ЭСН РК</span>
              </div>
              <div>
                <strong>18</strong>
                <span>городов РК</span>
              </div>
              <div>
                <strong>24/7</strong>
                <span>AI-помощник</span>
              </div>
            </div>
            <div className="lux-faq-actions">
              <button type="button" className="lux-faq-btn lux-faq-btn--primary" onClick={openAssistant}>
                Задать вопрос в чат
              </button>
              <a
                href={LEGAL_OPERATOR.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="lux-faq-btn lux-faq-btn--ghost"
              >
                WhatsApp {LEGAL_OPERATOR.whatsapp}
              </a>
            </div>
          </div>
        </div>

        <div className="lux-faq-list">
          {FAQS.map((f, i) => (
            <details key={f.q} className="lux-faq-item" open={i === 0}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
