const articles = [
  { descricaoArea: 'FRESCOS', descricaoDivisao: 'FRUTAS', descricaoCategoria: 'PERAS' },
  { descricaoArea: 'FRESCOS', descricaoDivisao: 'VEGETAIS', descricaoCategoria: 'ALFACES' },
  { descricaoArea: 'MERCEARIA', descricaoDivisao: 'LATICINIOS', descricaoCategoria: 'QUEIJO' }
];
let selectedArea = null;
let selectedDivision = null;

function getListData() {
    let listData = [];
    if (!selectedArea) {
      listData = Array.from(new Set(articles.map(p => p.descricaoArea).filter(Boolean)));
    } else if (!selectedDivision) {
      listData = ["__MOSTRAR_TODOS__", ...Array.from(new Set(articles.filter(p => p.descricaoArea === selectedArea).map(p => p.descricaoDivisao).filter(Boolean)))];
    } else {
      listData = ["__MOSTRAR_TODOS__", ...Array.from(new Set(articles.filter(p => p.descricaoDivisao === selectedDivision).map(p => p.descricaoCategoria).filter(Boolean)))];
    }
    return listData;
}

console.log("Initial:", getListData());
selectedArea = 'FRESCOS';
console.log("After selecting FRESCOS:", getListData());
selectedDivision = 'FRUTAS';
console.log("After selecting FRUTAS:", getListData());
