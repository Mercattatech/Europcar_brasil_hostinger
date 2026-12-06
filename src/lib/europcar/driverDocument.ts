export type DriverDocumentType = 'CPF' | 'PASSPORT';

export interface NormalizedDriverDocument {
  documentType: DriverDocumentType;
  cpfDigits: string;
  passportCode: string;
  xrsDocNumber: string;
  displayDocument: string;
}

export function normalizeDriverDocument(customerData: any): NormalizedDriverDocument {
  const rawType = String(customerData?.documentType || '').trim().toUpperCase();
  const rawCpf = String(customerData?.cpf || '').trim();
  const rawPassport = String(customerData?.passport || customerData?.document || '').trim();

  const documentType: DriverDocumentType =
    rawType === 'PASSPORT' || (!rawCpf && rawPassport.length > 0)
      ? 'PASSPORT'
      : 'CPF';

  const cpfDigits = documentType === 'CPF'
    ? rawCpf.replace(/\D/g, '').slice(0, 14)
    : '';

  const passportCode = documentType === 'PASSPORT'
    ? rawPassport.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)
    : '';

  const xrsDocNumber = documentType === 'PASSPORT'
    ? passportCode
    : cpfDigits.slice(0, 11);

  const displayDocument = documentType === 'PASSPORT'
    ? (passportCode ? `Passaporte ${passportCode}` : '')
    : rawCpf;

  return {
    documentType,
    cpfDigits,
    passportCode,
    xrsDocNumber,
    displayDocument,
  };
}

export interface CieloCustomerPayload {
  Name: string;
  Identity?: string;
}

export function buildCieloCustomer(
  customerData: any,
  method: 'CREDIT' | 'PIX'
): { customer: CieloCustomerPayload; error?: undefined } | { customer?: undefined; error: string } {
  const name = `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim() || 'Cliente Europcar';
  const doc = normalizeDriverDocument(customerData);

  if (method === 'PIX') {
    if (doc.documentType === 'PASSPORT' || doc.cpfDigits.length < 11) {
      return {
        error: 'O pagamento via PIX exige um CPF brasileiro válido. Para clientes estrangeiros com passaporte, selecione Cartão de Crédito.',
      };
    }
    return {
      customer: {
        Name: name,
        Identity: String(customerData.cpf).trim(),
      },
    };
  }

  if (doc.documentType === 'CPF' && doc.cpfDigits.length > 0) {
    return {
      customer: {
        Name: name,
        Identity: doc.cpfDigits,
      },
    };
  }

  return {
    customer: {
      Name: name,
    },
  };
}

export function formatPhoneInput(value: string): string {
  if (!value) return '';

  const digits = value.replace(/\D/g, '');
  const trimmed = value.trim();

  if (trimmed.startsWith('+') && digits.length >= 2 && !digits.startsWith('55')) {
    const rest = trimmed.slice(1).replace(/[^\d\s-]/g, '').replace(/\s{2,}/g, ' ');
    let out = '+';
    let digitCount = 0;
    for (const ch of rest) {
      if (/\d/.test(ch)) {
        if (digitCount >= 15) break;
        digitCount++;
        out += ch;
      } else {
        out += ch;
      }
    }
    return out;
  }

  let r = digits;
  if (r.length > 13) r = r.substring(0, 13);

  // +55 (11) 99999-9999
  if (r.length > 11) {
    return `+${r.substring(0, 2)} (${r.substring(2, 4)}) ${r.substring(4, 9)}-${r.substring(9, 13)}`;
  } else if (r.length > 7) {
    return `+${r.substring(0, 2)} (${r.substring(2, 4)}) ${r.substring(4, 8)}-${r.substring(8, 12)}`;
  } else if (r.length > 4) {
    return `+${r.substring(0, 2)} (${r.substring(2, 4)}) ${r.substring(4)}`;
  } else if (r.length > 2) {
    return `+${r.substring(0, 2)} (${r.substring(2)}`;
  } else if (r.length > 0) {
    return `+${r}`;
  }
  return r;
}
