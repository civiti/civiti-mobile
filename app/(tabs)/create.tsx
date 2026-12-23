import { Redirect } from 'expo-router';

/** The tab opens `/new-issue` over the tabs, see `_layout.tsx`. Only a link can land here. */
export default function CreateTab() {
  return <Redirect href="/" />;
}
