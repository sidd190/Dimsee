const mongoose = require("mongoose");

const supportsTransactions = async () => {
  const result = await mongoose.connection.db
    .admin()
    .command({ hello: 1 });

  return Boolean(
    result.setName || result.msg === "isdbgrid"
  );
};

const runWithTransaction = async (
  transactionOperation,
  fallbackOperation
) => {
  const supported = await supportsTransactions();

  if (!supported) {
    return fallbackOperation();
  }

  let result;

  await mongoose.connection.transaction(
    async (session) => {
      result = await transactionOperation(session);
    }
  );

  return result;
};

module.exports = {
  supportsTransactions,
  runWithTransaction,
};