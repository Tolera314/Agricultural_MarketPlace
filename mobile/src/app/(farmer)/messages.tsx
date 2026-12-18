import React from 'react';
import { ConversationListView } from '../../components/ConversationList';

export default function FarmerMessagesScreen() {
  return (
    <ConversationListView
      subtitle="Chat with buyers interested in your produce"
      emptySubtitle="Messages from buyers will appear here."
      fallbackName="Buyer"
    />
  );
}
