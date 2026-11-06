const { withGradleProperties } = require('@expo/config-plugins');

module.exports = function withAsyncStorageLimit(config) {
  return withGradleProperties(config, (config) => {
    const key = 'AsyncStorage_db_size_in_MB';
    const value = '150';
    const oldProp = config.modResults.find(
      (prop) => prop.type === 'property' && prop.key === key
    );
    if (oldProp) {
      oldProp.value = value;
    } else {
      config.modResults.push({
        type: 'property',
        key,
        value,
      });
    }
    return config;
  });
};
