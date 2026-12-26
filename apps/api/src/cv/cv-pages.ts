import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../common/api.exception.js';

export function cvPagesError(results: { lang: 'pt' | 'en'; pages: number }[]) {
  const counts = results
    .map(
      ({ lang, pages }) =>
        `${pages} ${pages === 1 ? 'página' : 'páginas'} em ${lang === 'en' ? 'inglês' : 'português'}`,
    )
    .join(' e ');
  return new ApiException(
    HttpStatus.CONFLICT,
    'CV_PAGES',
    `O currículo ficaria com ${counts}, fora do padrão de duas páginas. Confirme para continuar assim.`,
  );
}
