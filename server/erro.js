export class Erro extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }
