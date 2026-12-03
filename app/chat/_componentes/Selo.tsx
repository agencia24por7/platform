import { IconeDeEstadoSvg } from '@/../app/_components/EstadoComIcone';
import type { IconeDeEstado } from '@/modules/ia/interface/apresentacao';
import type { TomNaTela } from '@/modules/conversas/interface/telaDoChat';

export function Selo({ icone, tom, rotulo }: { readonly icone: IconeDeEstado; readonly tom: TomNaTela; readonly rotulo: string }) {
  return (
    <span className={tom === 'neutral' ? 'pill' : `pill pill--${tom}`}>
      <IconeDeEstadoSvg icone={icone} />
      {rotulo}
    </span>
  );
}
