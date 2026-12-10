export interface EquipmentCatalogMeta {
  name: string;
  icon: string;
  description: string;
  maxQty: number;
}

export const EQUIPMENT_CATALOG: Record<string, EquipmentCatalogMeta> = {
  CSB: { name: 'Assento de bebê (1–3 anos)', icon: '👶', description: 'Cadeira infantil para crianças de 1 a 3 anos (grupo 1, 9–18 kg).', maxQty: 3 },
  CSI: { name: 'Bebê conforto (0–12 meses)', icon: '👶', description: 'Cadeira infantil voltada para trás para bebês de 0 a 12 meses (até 13 kg).', maxQty: 3 },
  CST: { name: 'Assento criança (4–7 anos)', icon: '🧒', description: 'Cadeira para crianças de 4 a 7 anos (15–30 kg).', maxQty: 3 },
  CBS: { name: 'Assento de elevação Booster (8–12 anos)', icon: '💺', description: 'Assento de elevação para crianças de 8 a 12 anos (até 150 cm / 22–36 kg).', maxQty: 3 },
  BST: { name: 'Assento de elevação Booster (8–12 anos)', icon: '💺', description: 'Assento de elevação para crianças de 8 a 12 anos (até 150 cm / 22–36 kg).', maxQty: 3 },
  NVS: { name: 'Sistema de navegação GPS', icon: '🗺️', description: 'Navegador GPS portátil com mapas atualizados.', maxQty: 1 },
  NAV: { name: 'Sistema de navegação GPS', icon: '🗺️', description: 'GPS com mapeamento local e internacional.', maxQty: 1 },
  TOL: { name: 'Ativação de pedágio eletrônico (Via Verde / Toll)', icon: '🛣️', description: 'Taxa de ativação do dispositivo eletrônico para pedágios e portagens (ex: Via Verde). O valor do consumo será cobrado pela locadora.', maxQty: 1 },
  TOLL: { name: 'Ativação de pedágio eletrônico (Via Verde / Toll)', icon: '🛣️', description: 'Taxa de ativação do dispositivo eletrônico para pedágios.', maxQty: 1 },
  VVR: { name: 'Ativação de dispositivo Via Verde', icon: '🛣️', description: 'Taxa de ativação para pagamento automático de portagens em Portugal.', maxQty: 1 },
  ETL: { name: 'Ativação de pedágio eletrônico', icon: '🛣️', description: 'Taxa de ativação de dispositivo eletrônico para pedágios.', maxQty: 1 },
  ADD: { name: 'Condutor adicional', icon: '👤', description: 'Permite compartilhar a direção em longas viagens.', maxQty: 3 },
  ADR: { name: 'Condutor adicional', icon: '👤', description: 'Condutor extra habilitado a dirigir o veículo alugado.', maxQty: 3 },
  JAC: { name: 'Sobretaxa motorista jovem', icon: '🧑‍🦱', description: 'Exigida para motoristas com menos de 25 anos.', maxQty: 2 },
  YOU: { name: 'Sobretaxa motorista jovem', icon: '🧑‍🦱', description: 'Taxa para motoristas com menos de 25 anos.', maxQty: 2 },
  TRH: { name: 'Engate para reboque', icon: '🔗', description: 'Suporte para reboque de trailers ou caravanas.', maxQty: 1 },
  CBF: { name: 'Taxa transfronteiriça', icon: '🌍', description: 'Permite conduzir o veículo em países adicionais.', maxQty: 1 },
  LRC: { name: 'Taxa transfronteiriça', icon: '🌍', description: 'Autorização para condução em países adicionais.', maxQty: 1 },
  DVD: { name: 'Diesel garantido', icon: '⛽', description: 'Disponível apenas para categorias EDMR, CDMR, EVMR, IVMR e SDMR.', maxQty: 1 },
  SKR: { name: 'Rack de esqui', icon: '🎿', description: 'Suporte para transporte de esquis no teto do veículo.', maxQty: 2 },
  SKB: { name: 'Rack de esqui', icon: '🎿', description: 'Rack para esquis ou snowboards.', maxQty: 2 },
  SKV: { name: 'Rack de esqui', icon: '🎿', description: 'Rack para transporte de esquis.', maxQty: 2 },
  SNO: { name: 'Correntes para neve', icon: '⛓️', description: 'Correntes para pneus — obrigatórias em certas regiões.', maxQty: 2 },
  SNR: { name: 'Sobretaxa motorista sênior', icon: '👴', description: 'Taxa para motoristas acima da idade máxima.', maxQty: 1 },
  CHN: { name: 'Correntes para neve', icon: '⛓️', description: 'Correntes para pneus em condições de neve.', maxQty: 2 },
  WFI: { name: 'Wi-Fi portátil', icon: '📶', description: 'Hotspot Wi-Fi móvel com dados inclusos.', maxQty: 1 },
  LUG: { name: 'Proteção de bagagem', icon: '🧳', description: 'Cobertura para danos ou roubo de bagagem.', maxQty: 1 },
  HEL: { name: 'Capacete de motocicleta', icon: '🪖', description: 'Capacete fornecido junto com o veículo.', maxQty: 2 },
  MMS: { name: 'Proteção de espelhos', icon: '🪞', description: 'Cobertura adicional para espelhos retrovisores.', maxQty: 1 },
  JAB: { name: 'Dispositivo antiabandono', icon: '🔔', description: 'Alarme antiabandono para crianças.', maxQty: 1 },
  STR: { name: 'Pneus de neve', icon: '🛞', description: 'Pneus especiais para condições de neve.', maxQty: 1 },
  DSL: { name: 'Carga para carros a diesel', icon: '⛽', description: 'Suplemento para veículos a diesel.', maxQty: 1 },
  EMS: { name: 'Serviço de emergência no exterior', icon: '🆘', description: 'Assistência de emergência para viagens internacionais.', maxQty: 1 },
  LSR: { name: 'Cinta de amarração com catraca', icon: '🔧', description: 'Cinta para fixação de carga.', maxQty: 1 },
};

export const QUICK_ADD_EQUIPMENT_CODES = ['CSB', 'CSI', 'CST', 'CBS', 'ADD', 'NVS', 'WFI', 'SNO'] as const;

export function getEquipmentMeta(code: string, fallbackDescr?: string): EquipmentCatalogMeta {
  const norm = String(code || '').trim().toUpperCase();
  const known = EQUIPMENT_CATALOG[norm];
  if (known) return known;
  return {
    name: fallbackDescr?.trim() || norm,
    icon: '📦',
    description: fallbackDescr?.trim() || '',
    maxQty: 1,
  };
}
