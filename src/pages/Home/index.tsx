import { useEffect } from 'preact/hooks';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Pagination } from 'swiper/modules';

import { ErrorMessage } from '../../components/ErrorMessage/ErrorMessage';
import { LightTimer } from '../../components/LightTimer/LightTimer';
import { TimeTable } from '../../components/ChartTable/TimeTable';
import { NextState } from '../../components/NextState/NextState';
import { StatTable } from '../../components/StatTable/StatTable';
import { Loading } from '../../components/Loading/Loading';
import { Status } from '../../components/Status/Status';
import { State } from '../../state/svtilo-app-state';
import { Utils } from '../../utils/utils';

import './style.less';

export function Home() {
  const fetchData = Utils.debounce_leading(async () => {
    State.value = { ...State.value, loading: true, error: null };
    const area = Utils.getAreaFromQuery();

    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}${import.meta.env.VITE_API_PATH}${area ? '?' + area : ''}`);
      const data = await response.json();

      const scheduleImg = null; // await Utils.getScheduleImg();

      if (data?.timestamp != null) {
        State.value = { ...State.value, data, scheduleImg, loading: false, error: null };
      } else {
        throw new Error('Error fetching data');
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      State.value = { ...State.value, loading: false, error: 'Виникла помилка. Спробуйте оновити сторінку.' };
    }
  });

  useEffect(() => {
    fetchData();

    const handleFocus = () => {
      fetchData();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchData();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const { data, scheduleImg, loading, error } = State.value;
  const chartSlideId = scheduleImg ? 2 : 1;
  const initialSlide = location.hash === '#chart' ? chartSlideId : 0;

  return (
    <>
      {loading && <Loading />}
      {error && <ErrorMessage message={error} />}
      {!error && data?.timestamp != null && (
        <>
          <section>
            <Status />
          </section>
          <section>
            <NextState />
          </section>
          <section>
            <LightTimer />
          </section>
          <Swiper
            initialSlide={initialSlide}
            slidesPerView={'auto'}
            pagination={{ clickable: true }}
            modules={[Pagination]}
            className="stats-swiper"
          >
            {scheduleImg && (
              <SwiperSlide>
                <img className="schedule-img" src={`assets/schedule.jpeg?${Math.random()}`} alt="Графік вимкненнь" />
              </SwiperSlide>
            )}
            <SwiperSlide>
              <StatTable />
            </SwiperSlide>
            <SwiperSlide>
              <TimeTable />
            </SwiperSlide>
          </Swiper>
          <a href="https://stats.svitloe.coderak.net" class="stats-link">
            Детальна статистика проекту
          </a>
        </>
      )}
    </>
  );
}
