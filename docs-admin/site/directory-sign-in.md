---
title: Directory (LDAP) sign-in
summary: Let people sign in with their directory account, and how they join a house.
space: administration
path: handled-ldap
parent: handled-waypoints-admin
published: true
sidebar_position: 5
---

# Directory (LDAP) sign-in

Handled can sign people in against LDAP, Active Directory or FreeIPA. Set it up under **Admin > Directory sign-in**.

1. Pick a preset button (it fills in the search boxes), then enter the server address and a service account.
2. **Test connection** checks the server and service account. **Try a sign-in** checks one real account. Neither changes anything.
3. Choose **New people join** a house. Everyone who signs in joins it with their own profile. With none chosen, each person gets a house of their own.
4. Optional: turn on **New people need approval**. Name a group whose members skip approval. Waiting people appear in **Directory users** and at the top of **Houses**, where you choose Approve or Decline.
5. Optional: name an administrators group. Its members become administrators; the last administrator is never demoted.

A house with its own password is never taken over by a matching directory name. Directory users can still set their own display name and picture on their profile.

**Directory users** lists everyone who has signed in: who is waiting, which house each opens, and when they last signed in. You can move someone to another house or remove them.

On each person's card you can change their **display name** and **email**, and switch **Administrator** on or off. Names and emails you change here stay put when they next sign in. If an administrators group is set, the group decides each time instead. Approving or moving someone gives them a profile straight away, so they appear under People.
